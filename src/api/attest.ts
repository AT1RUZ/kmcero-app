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
import { APP_CHANNEL, APP_ENV, APP_PACKAGE_ID, APP_VERSION_CODE, APP_VERSION_NAME } from './config';
import type { AttestKeyKind, ClientPathKind } from './endpoints';
import { apiErrorFromHttp, createApiError } from './errors';
import { ensureFreshMeta, invalidateMeta, resolveMetaKey, resolveMetaPath } from './metaStore';
import { isEmptyBody, rawFetch, readBody } from './transport';
import type { ClientMeta } from './types';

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
  httpStep: 'challenge' | 'register' | null;
  pathSlug: string | null;
} = {
  packageIdSuffix: null,
  certShaPrefix: null,
  httpStep: null,
  pathSlug: null,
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
  httpStep: 'challenge' | 'register' | null;
  pathSlug: string | null;
} {
  return {
    popT4: lastKnownPopT4,
    attestMode: lastKnownAttestMode,
    packageIdSuffix: lastAttestAttemptDiag.packageIdSuffix,
    certShaPrefix: lastAttestAttemptDiag.certShaPrefix,
    httpStep: lastAttestAttemptDiag.httpStep,
    pathSlug: lastAttestAttemptDiag.pathSlug,
  };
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
      httpStep: kind === 'attestGet' ? 'challenge' : 'register',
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

    let payload: Record<string, unknown>;
    let jkt = '';
    if (useAppKey) {
      const keyInfo = await provider.ensureSigningKey();
      jkt = keyInfo.jkt;
      const enrollCanonical = buildEnrollCanonical({
        nonce,
        packageId: APP_PACKAGE_ID,
        certSha256,
        versionCode: APP_VERSION_CODE,
        channel: APP_CHANNEL,
        jkt: keyInfo.jkt,
      });
      const registrationSignature = await provider.signBase64Url(utf8ToBytes(enrollCanonical));
      const kid = provider.pickBootstrapKid(hmacKids);
      const bootstrapCanonical = buildBootstrapCanonical(kid, enrollCanonical, registrationSignature);
      // MAC en nativo: el secreto HMAC no cruza a JS.
      const { mac } = await provider.computeBootstrapMac(kid, bootstrapCanonical);
      payload = {
        mode: 'register',
        [k('nonce')]: nonce,
        [k('packageId')]: APP_PACKAGE_ID,
        [k('certSha256')]: certSha256,
        versionCode: APP_VERSION_CODE,
        versionName: APP_VERSION_NAME,
        channel: APP_CHANNEL,
        publicKeySpki: keyInfo.publicKeySpkiB64Url,
        jkt: keyInfo.jkt,
        registrationSignature,
        bootstrap: { kid, mac },
      };
    } else {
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
      payload = {
        [k('nonce')]: nonce,
        [k('packageId')]: APP_PACKAGE_ID,
        [k('certSha256')]: certSha256,
        [k('mac')]: macHex,
      };
    }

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
    await secureStorage.setInstallationMeta(
      mode === 'app-key'
        ? {
            installationId: String(out.installationId ?? ''),
            keyId: String(out.keyId ?? ''),
            buildId: String(out.buildId ?? ''),
            jkt: String(out.jkt ?? jkt),
            isPopT4: true,
          }
        : null,
    );
    lastKnownAttestMode = mode;
    noteDevicePassPopMode(mode === 'app-key');
    diag('attest', 'OK', {
      path: mode,
      status: result.res.status,
      isPopT4: mode === 'app-key',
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
