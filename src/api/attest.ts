/**
 * Obtención y renovación de `x-dp` (device-pass), 01 §2.2 y 03 §5.6 `attestClient.ts`:
 *  1. GET `paths[po[0]]` -> challenge `{ [keys.nonce], purpose, hmacKids? }`.
 *  2. POST `paths[po[1]]` con claves renombradas por `meta.keys[]`:
 *     - **Producción (por defecto):** `app-key` (t=4) si hay módulo nativo y el servidor
 *       no pide explícitamente `legacy-app-hmac`;
 *     - `app-hmac` (t=3) solo fallback: sin nativo (Expo Go / requiere EAS) o servidor legacy.
 *  3. Guarda `[keys.dp]` en SecureStore.
 * Bypass (`X-App-Attest-Bypass`): solo APP_ENV≠production; nunca en producción.
 */

import { getAppKeyProvider, buildBootstrapCanonical, buildEnrollCanonical } from '../security/appKey';
import { bytesToHex, utf8ToBytes } from '../security/crypto/encoding';
import { hmacSha256Bytes } from '../security/crypto/sha256';
import { decodeJwtExpMs, secureStorage } from '../security/secureStorage';
import {
  allowDevSecurityFallbacks,
  getDevAttestBypassToken,
  getDevOnlyHmacSecret,
  getDevOnlySigningCertSha256Hex,
} from '../security/securityConfig';
import { APP_CHANNEL, APP_PACKAGE_ID, APP_VERSION_CODE, APP_VERSION_NAME } from './config';
import type { AttestKeyKind, ClientPathKind } from './endpoints';
import { apiErrorFromHttp, createApiError } from './errors';
import { ensureFreshMeta, invalidateMeta, resolveMetaKey, resolveMetaPath } from './metaStore';
import { isEmptyBody, rawFetch, readBody } from './transport';
import type { ClientMeta } from './types';

/** Renovar `x-dp` este margen antes de su `exp`. */
export const DEVICE_PASS_RENEW_MARGIN_MS = 120_000;

export type AttestMode = 'app-hmac' | 'app-key';

let inflightAttest: Promise<string> | null = null;

export function isDevicePassExpiring(dp: string | null | undefined, now = Date.now()): boolean {
  if (!dp) return true;
  const exp = decodeJwtExpMs(dp);
  return exp === null || now >= exp - DEVICE_PASS_RENEW_MARGIN_MS;
}

/** Devuelve un `x-dp` vigente; re-atesta bajo una única petición en vuelo si falta o vence. */
export async function ensureFreshDevicePass(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const existing = await secureStorage.getDevicePass();
    if (existing && !isDevicePassExpiring(existing)) return existing;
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
): Promise<{ res: Response; body: unknown; meta: ClientMeta }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const meta = await ensureFreshMeta();
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await rawFetch(resolveMetaPath(meta, kind), {
      method: init.method,
      headers: Object.keys(headers).length ? headers : undefined,
      body: init.body,
    });
    const body = await readBody(res);
    if (res.status === 404 && isEmptyBody(body) && attempt === 0) {
      invalidateMeta();
      continue;
    }
    return { res, body, meta };
  }
  throw createApiError('NOT_FOUND_EMPTY', 'Slot de attest no encontrado tras refrescar meta', { httpStatus: 404 });
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

async function tryDevBypass(): Promise<string | null> {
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
      'Attest en producción requiere EAS build con módulo kmcero-keystore ' +
        '(certSha256 nativo). Expo Go / EXPO_PUBLIC_DEV_CERT_SHA256 no son válidos en APP_ENV=production.',
    );
  }
  return getDevOnlySigningCertSha256Hex();
}

async function performAttestation(): Promise<string> {
  const bypassed = await tryDevBypass();
  if (bypassed) return bypassed;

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

  const provider = getAppKeyProvider();
  const nativeAvailable = provider.isAvailable();
  const purposeRaw = typeof json.purpose === 'string' ? json.purpose : null;
  // Preferir app-key en prod cuando hay nativo; solo forzar hmac si el servidor pide legacy.
  const purpose =
    purposeRaw ?? (nativeAvailable ? 'installation-enrollment' : 'legacy-app-hmac');
  const hmacKids = Array.isArray(json.hmacKids) ? json.hmacKids.filter((x): x is string => typeof x === 'string') : [];

  const useAppKey = nativeAvailable && purpose !== 'legacy-app-hmac';
  const certSha256 = await resolveCertSha256(nativeAvailable);

  let payload: Record<string, unknown>;
  let mode: AttestMode;
  let jkt = '';
  if (useAppKey) {
    mode = 'app-key';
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
    mode = 'app-hmac';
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
        'Attest app-key (t=4) requiere EAS / development build con módulo kmcero-keystore. ' +
          'Expo Go no es válido en producción. app-hmac solo es fallback local (APP_ENV≠production) ' +
          'o cuando el servidor anuncia purpose=legacy-app-hmac.',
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
    throw apiErrorFromHttp({ status: result.res.status, body: result.body, retryAfter: result.res.headers.get('retry-after') });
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
  return dpValue;
}
