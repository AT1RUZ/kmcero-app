/**
 * Obtención y renovación de `x-dp` (device-pass), 01 §2.2 y 03 §5.6 `attestClient.ts`:
 *  1. GET `paths[po[0]]` -> challenge `{ [keys.nonce], purpose, hmacKids? }`.
 *  2. POST `paths[po[1]]` con claves renombradas por `meta.keys[]`:
 *     - **Producción (por defecto):** `app-key` (t=4) si hay módulo nativo y el servidor
 *       no pide explícitamente `legacy-app-hmac`;
 *     - `app-hmac` (t=3) solo fallback: sin nativo (Expo Go / requiere EAS) o servidor legacy.
 *  3. Guarda `[keys.dp]` en SecureStore.
 *
 * Camino activo: solo attest real (app-key / app-hmac).
 * Renovación `x-dp`: `ensureFreshDevicePass` (margen ~120 s). Con app-key y
 * `installationMeta.jkt` conocido: `mode=register` primero (reemisión idempotente A);
 * si 400/404 opaco → challenge fresco + `mode=renew` (contrato B). No usa
 * `installations/rotate` con dp caducado.
 * Bypass (`X-App-Attest-Bypass`): TODO no usar por ahora — inerte vía
 * `ENABLE_ATTEST_BYPASS = false` / `getDevAttestBypassToken()` siempre null.
 */

import { getAppKeyProvider, buildBootstrapCanonical, buildEnrollCanonical } from '../security/appKey';
import { bytesToHex, utf8ToBytes } from '../security/crypto/encoding';
import { hmacSha256Bytes } from '../security/crypto/sha256';
import { decodeJwtExpMs, secureStorage } from '../security/secureStorage';
import {
  allowDevSecurityFallbacks,
  ENABLE_ATTEST_BYPASS,
  getDevAttestBypassToken,
  getDevOnlyHmacSecret,
  getDevOnlySigningCertSha256Hex,
} from '../security/securityConfig';
import { diag, diagErrorFields } from '../telemetry/logger';
import {
  APP_CHANNEL,
  APP_ENV,
  APP_PACKAGE_ID,
  APP_VERSION_CODE,
  APP_VERSION_NAME,
  ATTEST_MAX_BODY_BYTES,
} from './config';
import type { AttestKeyKind, ClientPathKind } from './endpoints';
import { ApiError, apiErrorFromHttp, createApiError, isApiErrorCode } from './errors';
import { ensureFreshMeta, invalidateMeta, resolveMetaKey, resolveMetaPath } from './metaStore';
import { isEmptyBody, rawFetch, readBody } from './transport';
import type { ClientMeta } from './types';

/** Modo de payload `app-key`: enroll inicial vs reemisión de `x-dp` (mismo jkt). */
export type AppKeyAttestMode = 'register' | 'renew';

/** Bool seguro: ¿hay material HMAC (nativo o DEV env)? Nunca loguea el secreto. */
function isHmacMaterialConfigured(nativeAvailable: boolean): boolean {
  if (nativeAvailable) return true;
  if (!allowDevSecurityFallbacks()) return false;
  return Boolean((process.env.EXPO_PUBLIC_DEV_APP_HMAC ?? '').trim());
}

/** Renovar `x-dp` este margen antes de su `exp`. */
export const DEVICE_PASS_RENEW_MARGIN_MS = 120_000;

export type AttestMode = 'app-hmac' | 'app-key';

let inflightAttest: Promise<string> | null = null;

/** Último modo PoP conocido (solo diag Alert; sin secretos). */
let lastKnownPopT4: boolean | null = null;
/**
 * Camino de attest **intentado** (se fija al elegir path, no solo al éxito).
 * Así el Alert muestra `mode=t4` aunque el POST enroll falle con 400 vacío.
 */
let lastKnownAttestMode: AttestMode | null = null;

/** Diagnóstico seguro del último intento de enroll (sin secretos ni JWT). */
let lastAttestAttemptDiag: {
  packageIdSuffix: string | null;
  certShaPrefix: string | null;
  httpStep: 'challenge' | 'register' | 'renew' | null;
  pathSlug: string | null;
  /** Longitud de la cadena Key Attestation enviada (0 si no aplica). */
  attestationChainLen: number | null;
  /** Bytes UTF-8 del body JSON del POST attest (sin secretos). */
  bodyBytes: number | null;
} = {
  packageIdSuffix: null,
  certShaPrefix: null,
  httpStep: null,
  pathSlug: null,
  attestationChainLen: null,
  bodyBytes: null,
};

/** Sufijo corto de packageId para Alert (p. ej. `kmcerocliente`). */
function packageIdSuffixSafe(packageId: string): string {
  const parts = packageId.split('.').filter(Boolean);
  const last = parts[parts.length - 1] ?? packageId;
  return last.slice(-16) || '-';
}

/** Prefijo de 8 hex del cert (público; no es secreto). */
function certShaPrefixSafe(certSha256: string): string {
  const hex = certSha256.replace(/[^0-9a-f]/gi, '').toLowerCase();
  return hex.slice(0, 8) || '-';
}

/** Último segmento del path opaco de meta (sin query). */
function pathSlugSafe(path: string): string {
  const clean = path.split('?')[0] ?? path;
  const parts = clean.split('/').filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  return last.slice(0, 24) || '-';
}

/** Actualiza el flag PoP t=4 visto en runtime (httpClient / attest). */
export function noteDevicePassPopMode(isPopT4: boolean): void {
  lastKnownPopT4 = isPopT4;
}

/** Flags seguros para Alert de captcha (sin secretos ni JWT). */
export function getAttestDiagFlags(): {
  popT4: boolean | null;
  attestMode: AttestMode | null;
  packageIdSuffix: string | null;
  certShaPrefix: string | null;
  httpStep: 'challenge' | 'register' | 'renew' | null;
  pathSlug: string | null;
  attestationChainLen: number | null;
  bodyBytes: number | null;
} {
  return {
    popT4: lastKnownPopT4,
    attestMode: lastKnownAttestMode,
    packageIdSuffix: lastAttestAttemptDiag.packageIdSuffix,
    certShaPrefix: lastAttestAttemptDiag.certShaPrefix,
    httpStep: lastAttestAttemptDiag.httpStep,
    pathSlug: lastAttestAttemptDiag.pathSlug,
    attestationChainLen: lastAttestAttemptDiag.attestationChainLen,
    bodyBytes: lastAttestAttemptDiag.bodyBytes,
  };
}

/** 400/404 vacío u opaco: renew puede no existir aún (backend A) o register reusa jkt. */
function isOpaqueAttestReject(err: unknown): boolean {
  return (
    isApiErrorCode(err, 'BAD_REQUEST_EMPTY') ||
    isApiErrorCode(err, 'NOT_FOUND_EMPTY') ||
    (err instanceof ApiError && (err.httpStatus === 400 || err.httpStatus === 404))
  );
}

export function isDevicePassExpiring(dp: string | null | undefined, now = Date.now()): boolean {
  if (!dp) return true;
  const exp = decodeJwtExpMs(dp);
  return exp === null || now >= exp - DEVICE_PASS_RENEW_MARGIN_MS;
}

/** Devuelve un `x-dp` vigente; re-atesta bajo una única petición en vuelo si falta o vence. */
export async function ensureFreshDevicePass(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const existing = await secureStorage.getDevicePass();
    if (existing && !isDevicePassExpiring(existing)) {
      diag('attest', 'devicePass cache hit', { forceRefresh: false });
      return existing;
    }
    diag('attest', 'devicePass missing or expiring → attest', { forceRefresh: false, hadDp: Boolean(existing) });
  } else {
    diag('attest', 'devicePass force refresh → attest', { forceRefresh: true });
  }
  if (!inflightAttest) {
    inflightAttest = performAttestation().finally(() => {
      inflightAttest = null;
    });
  }
  return inflightAttest;
}

/** Fuerza una atestación nueva y devuelve el `x-dp` resultante. */
export function attestApp(): Promise<string> {
  return ensureFreshDevicePass(true);
}

/** Petición a un slot de attest con reintento único tras 404 vacío (rotación de meta). */
async function fetchAttestSlot(
  kind: Extract<ClientPathKind, 'attestGet' | 'attestPost'>,
  init: { method: 'GET' | 'POST'; body?: string; headers?: Record<string, string> },
): Promise<{ res: Response; body: unknown; meta: ClientMeta; path: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const meta = await ensureFreshMeta();
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    const path = resolveMetaPath(meta, kind);
    lastAttestAttemptDiag = {
      ...lastAttestAttemptDiag,
      // POST register/renew: el caller fija `httpStep` antes de llamar.
      ...(kind === 'attestGet' ? { httpStep: 'challenge' as const } : null),
      pathSlug: pathSlugSafe(path),
      packageIdSuffix: packageIdSuffixSafe(APP_PACKAGE_ID),
    };
    const res = await rawFetch(path, {
      method: init.method,
      headers: Object.keys(headers).length ? headers : undefined,
      body: init.body,
    });
    const body = await readBody(res);
    if (res.status === 404 && isEmptyBody(body) && attempt === 0) {
      invalidateMeta();
      continue;
    }
    return { res, body, meta, path };
  }
  throw createApiError('NOT_FOUND_EMPTY', 'Slot de attest no encontrado tras refrescar meta', { httpStatus: 404 });
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

/**
 * TODO: no usar por ahora — bypass attest desactivado (`ENABLE_ATTEST_BYPASS = false`).
 * Conservado inerte; nunca envía `X-App-Attest-Bypass` mientras el flag duro sea false.
 */
async function tryDevBypass(): Promise<string | null> {
  if (!ENABLE_ATTEST_BYPASS) return null;
  const token = getDevAttestBypassToken();
  if (!token) return null;
  const challenge = await fetchAttestSlot('attestGet', {
    method: 'GET',
    headers: { 'X-App-Attest-Bypass': token },
  });
  if (!challenge.res.ok) return null;
  const out = asRecord(challenge.body);
  const dpValue = out[resolveMetaKey(challenge.meta, 'dp')] ?? out.dp;
  if (typeof dpValue !== 'string' || !dpValue) return null;
  await secureStorage.setDevicePass(dpValue);
  await secureStorage.setInstallationMeta(null);
  return dpValue;
}

async function resolveCertSha256(nativeAvailable: boolean): Promise<string> {
  const provider = getAppKeyProvider();
  if (nativeAvailable) {
    return (await provider.getSigningCertSha256Hex()).toLowerCase();
  }
  if (!allowDevSecurityFallbacks()) {
    throw createApiError(
      'UNKNOWN',
      'Se necesita un build nativo (EAS / development client) con kmcero-keystore. Expo Go no sirve en producción.',
      { action: 'checkClockAndReattest', userFacing: true },
    );
  }
  return getDevOnlySigningCertSha256Hex();
}

async function performAttestation(): Promise<string> {
  const provider = getAppKeyProvider();
  const nativeAvailable = provider.isAvailable();
  const hmacConfigured = isHmacMaterialConfigured(nativeAvailable);
  diag('attest', 'start', {
    appEnv: APP_ENV,
    packageId: APP_PACKAGE_ID,
    channel: APP_CHANNEL,
    versionCode: APP_VERSION_CODE,
    keystoreAvailable: nativeAvailable,
    hmacConfigured,
    bypassEnabled: ENABLE_ATTEST_BYPASS,
  });

  let path: AttestMode | 'bypass' | 'unknown' = 'unknown';
  try {
    const bypassed = await tryDevBypass();
    if (bypassed) {
      path = 'bypass';
      diag('attest', 'OK', { path, status: 'bypass' });
      return bypassed;
    }

    const challenge = await fetchAttestSlot('attestGet', { method: 'GET' });
    if (!challenge.res.ok) {
      throw apiErrorFromHttp({
        status: challenge.res.status,
        body: challenge.body,
        retryAfter: challenge.res.headers.get('retry-after'),
      });
    }
    const meta = challenge.meta;
    const k = (kind: AttestKeyKind) => resolveMetaKey(meta, kind);
    const json = asRecord(challenge.body);
    const nonce = String(json[k('nonce')] ?? json.nonce ?? '');
    if (!nonce) throw createApiError('UNKNOWN', 'attest: el challenge no trae nonce');

    const purposeRaw = typeof json.purpose === 'string' ? json.purpose : null;
    // Preferir app-key en prod cuando hay nativo; solo forzar hmac si el servidor pide legacy.
    const purpose =
      purposeRaw ?? (nativeAvailable ? 'installation-enrollment' : 'legacy-app-hmac');
    const hmacKids = Array.isArray(json.hmacKids) ? json.hmacKids.filter((x): x is string => typeof x === 'string') : [];

    const useAppKey = nativeAvailable && purpose !== 'legacy-app-hmac';
    const mode: AttestMode = useAppKey ? 'app-key' : 'app-hmac';
    path = mode;
    // Intentado (no solo éxito): el Alert de 400 vacío puede mostrar mode=t4|hmac.
    lastKnownAttestMode = mode;
    diag('attest', 'path chosen', {
      path: mode,
      purpose,
      purposeFromServer: Boolean(purposeRaw),
      keystoreAvailable: nativeAvailable,
      hmacConfigured,
      hmacKidsCount: hmacKids.length,
    });

    const certSha256 = await resolveCertSha256(nativeAvailable);
    lastAttestAttemptDiag = {
      ...lastAttestAttemptDiag,
      packageIdSuffix: packageIdSuffixSafe(APP_PACKAGE_ID),
      certShaPrefix: certShaPrefixSafe(certSha256),
    };

    if (useAppKey) {
      // Key Attestation: challenge = nonce del servidor. El cliente no decide confianza.
      let keyInfo = await provider.ensureSigningKey(nonce);
      const prior = await secureStorage.getInstallationMeta();
      // Misma clave Keystore ⇒ mismo jkt. Rotate no sirve con dp muerto.
      // A: register idempotente. B: renew sin x-dp vigente. Probamos register primero (A);
      // si 400/404 opaco y hay instalación conocida, challenge fresco + renew (B).
      // Si migramos clave sin attestation → nuevo jkt → canRenew false (register limpio).
      const canRenew = Boolean(prior?.jkt && prior.jkt === keyInfo.jkt);
      let appKeyMode: AppKeyAttestMode = 'register';
      let activeNonce = nonce;
      let activeHmacKids = hmacKids;

      const loadAttestationChain = async (challengeNonce: string): Promise<string[]> => {
        // Re-asegura con el nonce activo (register o renew fresco). Si la clave ya tenía
        // cadena hardware, se reusa (challenge del cert = creación; re-attest por nonce
        // en cada renew = Fase 2). No fingir cadena ni bajar a web attest.
        keyInfo = await provider.ensureSigningKey(challengeNonce);
        if (!provider.getAttestationChain) {
          throw createApiError(
            'UNKNOWN',
            'attest: este build no puede emitir Key Attestation (módulo nativo desactualizado).',
            { action: 'checkClockAndReattest', userFacing: true },
          );
        }
        try {
          const chain = await provider.getAttestationChain();
          if (chain.length < 2) {
            throw createApiError(
              'UNKNOWN',
              'attest: el dispositivo no entregó cadena Key Attestation hardware. No se puede continuar en este build oficial.',
              { action: 'checkClockAndReattest', userFacing: true },
            );
          }
          return chain;
        } catch (err) {
          if (err instanceof ApiError) throw err;
          throw createApiError(
            'UNKNOWN',
            'attest: no se pudo obtener la cadena Key Attestation del Keystore.',
            { action: 'checkClockAndReattest', userFacing: true, cause: err },
          );
        }
      };

      const signAndPost = async (
        attestMode: AppKeyAttestMode,
        challengeNonce: string,
        kids: string[],
        keyOf: (kind: AttestKeyKind) => string,
      ) => {
        const attestationChain = await loadAttestationChain(challengeNonce);
        const enrollCanonical = buildEnrollCanonical({
          nonce: challengeNonce,
          packageId: APP_PACKAGE_ID,
          certSha256,
          versionCode: APP_VERSION_CODE,
          channel: APP_CHANNEL,
          jkt: keyInfo.jkt,
        });
        const registrationSignature = await provider.signBase64Url(utf8ToBytes(enrollCanonical));
        const kid = provider.pickBootstrapKid(kids);
        const bootstrapCanonical = buildBootstrapCanonical(kid, enrollCanonical, registrationSignature);
        // MAC en nativo: el secreto HMAC no cruza a JS.
        const { mac } = await provider.computeBootstrapMac(kid, bootstrapCanonical);
        // Cadena aditiva una sola vez: `attestationChain` es el campo que lee la API.
        // No duplicar en platformAttestation.chain — el POST attest tiene tope 16 KB
        // (ATTEST_MAX_BODY_BYTES) y una cadena X.509×2 suele pasarlo → 400 opaco.
        // platformAttestation solo tipifica; el servidor decide shadow/enforce.
        const payload: Record<string, unknown> = {
          mode: attestMode,
          [keyOf('nonce')]: challengeNonce,
          [keyOf('packageId')]: APP_PACKAGE_ID,
          [keyOf('certSha256')]: certSha256,
          versionCode: APP_VERSION_CODE,
          versionName: APP_VERSION_NAME,
          channel: APP_CHANNEL,
          publicKeySpki: keyInfo.publicKeySpkiB64Url,
          jkt: keyInfo.jkt,
          registrationSignature,
          bootstrap: { kid, mac },
          attestationChain,
          platformAttestation: { type: 'key-attestation' },
        };
        const body = JSON.stringify({
          [keyOf('app')]: { [keyOf('type')]: mode, [keyOf('payload')]: payload },
        });
        const bodyBytes = utf8ToBytes(body).byteLength;
        lastAttestAttemptDiag = {
          ...lastAttestAttemptDiag,
          httpStep: attestMode,
          attestationChainLen: attestationChain.length,
          bodyBytes,
        };
        diag('attest', 'app-key post', {
          appKeyMode: attestMode,
          hadInstallation: canRenew,
          attestationChainLen: attestationChain.length,
          bodyBytes,
          bodyLimit: ATTEST_MAX_BODY_BYTES,
        });
        if (bodyBytes > ATTEST_MAX_BODY_BYTES) {
          throw createApiError(
            'UNKNOWN',
            `attest: body app-key ${bodyBytes} B supera el límite del servidor (${ATTEST_MAX_BODY_BYTES} B).`,
            { action: 'checkClockAndReattest', userFacing: true },
          );
        }
        const result = await fetchAttestSlot('attestPost', { method: 'POST', body });
        if (!result.res.ok) {
          throw apiErrorFromHttp({
            status: result.res.status,
            body: result.body,
            retryAfter: result.res.headers.get('retry-after'),
          });
        }
        return result;
      };

      let result;
      try {
        result = await signAndPost('register', activeNonce, activeHmacKids, k);
      } catch (err) {
        if (!canRenew || !isOpaqueAttestReject(err)) throw err;
        diag('attest', 'register rejected → renew with fresh challenge', diagErrorFields(err));
        const renewChallenge = await fetchAttestSlot('attestGet', { method: 'GET' });
        if (!renewChallenge.res.ok) {
          throw apiErrorFromHttp({
            status: renewChallenge.res.status,
            body: renewChallenge.body,
            retryAfter: renewChallenge.res.headers.get('retry-after'),
          });
        }
        const renewK = (kind: AttestKeyKind) => resolveMetaKey(renewChallenge.meta, kind);
        const renewJson = asRecord(renewChallenge.body);
        const renewNonce = String(renewJson[renewK('nonce')] ?? renewJson.nonce ?? '');
        if (!renewNonce) throw createApiError('UNKNOWN', 'attest: renew challenge sin nonce');
        activeNonce = renewNonce;
        activeHmacKids = Array.isArray(renewJson.hmacKids)
          ? renewJson.hmacKids.filter((x): x is string => typeof x === 'string')
          : activeHmacKids;
        appKeyMode = 'renew';
        result = await signAndPost('renew', activeNonce, activeHmacKids, renewK);
      }

      const out = asRecord(result.body);
      const dpValue = out[resolveMetaKey(result.meta, 'dp')] ?? out.dp;
      if (typeof dpValue !== 'string' || !dpValue) throw createApiError('UNKNOWN', 'attest: respuesta sin device-pass');

      await secureStorage.setDevicePass(dpValue);
      await secureStorage.setInstallationMeta({
        installationId: String(out.installationId ?? prior?.installationId ?? ''),
        keyId: String(out.keyId ?? prior?.keyId ?? ''),
        buildId: String(out.buildId ?? prior?.buildId ?? ''),
        jkt: String(out.jkt ?? keyInfo.jkt),
        isPopT4: true,
      });
      lastKnownAttestMode = mode;
      noteDevicePassPopMode(true);
      diag('attest', 'OK', {
        path: mode,
        appKeyMode,
        status: result.res.status,
        isPopT4: true,
        dpPresent: true,
      });
      return dpValue;
    }

    const message = `${nonce}.${APP_PACKAGE_ID}.${certSha256}`;
    let macHex: string;
    if (nativeAvailable && provider.computeLegacyAppHmacHex) {
      macHex = await provider.computeLegacyAppHmacHex(message);
    } else if (allowDevSecurityFallbacks()) {
      const secret = getDevOnlyHmacSecret();
      macHex = bytesToHex(hmacSha256Bytes(utf8ToBytes(secret), utf8ToBytes(message)));
    } else {
      throw createApiError(
        'UNKNOWN',
        'Se necesita un build nativo (EAS / development client) con kmcero-keystore y KMCERO_BOOTSTRAP_HMAC. Expo Go no sirve en producción.',
        { action: 'checkClockAndReattest', userFacing: true },
      );
    }
    const payload: Record<string, unknown> = {
      [k('nonce')]: nonce,
      [k('packageId')]: APP_PACKAGE_ID,
      [k('certSha256')]: certSha256,
      [k('mac')]: macHex,
    };

    lastAttestAttemptDiag = { ...lastAttestAttemptDiag, httpStep: 'register' };
    const body = JSON.stringify({ [k('app')]: { [k('type')]: mode, [k('payload')]: payload } });
    const result = await fetchAttestSlot('attestPost', { method: 'POST', body });
    if (!result.res.ok) {
      throw apiErrorFromHttp({
        status: result.res.status,
        body: result.body,
        retryAfter: result.res.headers.get('retry-after'),
      });
    }
    const out = asRecord(result.body);
    const dpValue = out[resolveMetaKey(result.meta, 'dp')] ?? out.dp;
    if (typeof dpValue !== 'string' || !dpValue) throw createApiError('UNKNOWN', 'attest: respuesta sin device-pass');

    await secureStorage.setDevicePass(dpValue);
    await secureStorage.setInstallationMeta(null);
    lastKnownAttestMode = mode;
    noteDevicePassPopMode(false);
    diag('attest', 'OK', {
      path: mode,
      status: result.res.status,
      isPopT4: false,
      dpPresent: true,
    });
    return dpValue;
  } catch (err) {
    diag('attest', 'FAIL', {
      path,
      keystoreAvailable: nativeAvailable,
      hmacConfigured,
      ...diagErrorFields(err),
    });
    throw err;
  }
}
