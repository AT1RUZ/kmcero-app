/**
 * Configuración base de la API KM CERO / CUPET.
 * Fuente: app-oficial-expo/01-inventario-api-rest-graphql.md (secciones 2 y 2.1).
 *
 * Identidad pública vía EXPO_PUBLIC_*. Secretos de attest (HMAC bootstrap) van al
 * módulo nativo / EAS (`KMCERO_BOOTSTRAP_HMAC`), nunca como EXPO_PUBLIC_*.
 */

import { getAppEnv } from '../security/securityConfig';

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

/**
 * Entorno lógico (production por defecto). En EAS: eas.json → env.EXPO_PUBLIC_APP_ENV
 * (Expo solo embebe EXPO_PUBLIC_* en el bundle; APP_ENV queda para plugins nativos).
 */
export const APP_ENV = getAppEnv();

/** Base URL (producción por defecto; alias: https://kmcero.cu). Configurable con EXPO_PUBLIC_API_BASE_URL. */
export const API_BASE_URL = trimTrailingSlash(process.env.EXPO_PUBLIC_API_BASE_URL || 'https://www.kmcero.cu');

/** Alias aceptado por el backend para la misma base. */
export const API_BASE_URL_ALIAS = 'https://kmcero.cu';

/** Origen firmado en el canonical PoP `KM-CERO-POP/1` (APP_POP_ORIGIN del servidor). */
export const POP_ORIGIN = trimTrailingSlash(process.env.EXPO_PUBLIC_POP_ORIGIN || API_BASE_URL);

/** Identidad de la app enviada en attest (debe coincidir con `android.package` de app.json). */
export const APP_PACKAGE_ID = process.env.EXPO_PUBLIC_APP_PACKAGE_ID || 'cu.cupet.isp.kmcerocliente';

type NativeAppVersion = { buildVersion: string | null; applicationVersion: string | null };

function readNativeAppVersion(): NativeAppVersion {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Application = require('expo-application') as typeof import('expo-application');
    return {
      buildVersion: Application.nativeBuildVersion ?? null,
      applicationVersion: Application.nativeApplicationVersion ?? null,
    };
  } catch {
    return { buildVersion: null, applicationVersion: null };
  }
}

/**
 * versionCode real del binario (Android `versionCode` / iOS `CFBundleVersion`). Con EAS
 * `autoIncrement` + `appVersionSource: remote` solo el nativo conoce el valor correcto:
 * el env (o 1) es fallback para web / Jest, donde no hay binario.
 */
export function resolveAppVersionCode(nativeBuildVersion: string | null | undefined, envValue: string | undefined): number {
  const native = Number.parseInt((nativeBuildVersion ?? '').trim(), 10);
  if (Number.isFinite(native) && native > 0) return native;
  const fallback = Number.parseInt((envValue ?? '').trim(), 10);
  return Number.isFinite(fallback) && fallback > 0 ? fallback : 1;
}

export function resolveAppVersionName(nativeApplicationVersion: string | null | undefined, envValue: string | undefined): string {
  return nativeApplicationVersion?.trim() || envValue?.trim() || '1.0.0';
}

const NATIVE_APP_VERSION = readNativeAppVersion();

export const APP_VERSION_NAME = resolveAppVersionName(
  NATIVE_APP_VERSION.applicationVersion,
  process.env.EXPO_PUBLIC_APP_VERSION_NAME,
);
export const APP_VERSION_CODE = resolveAppVersionCode(
  NATIVE_APP_VERSION.buildVersion,
  process.env.EXPO_PUBLIC_APP_VERSION_CODE,
);
export const APP_CHANNEL = process.env.EXPO_PUBLIC_APP_CHANNEL || 'direct';

/** Token que DEBE contener el User-Agent de la app oficial (OFFICIAL_APP_UA del servidor). */
export const OFFICIAL_APP_UA = process.env.EXPO_PUBLIC_OFFICIAL_UA_TOKEN || 'OFFICIAL_APP_UA_KMCERO';

/**
 * Si `true`, el boot anónimo va a login (alineado con backend `PUBLIC_SHOP_ENABLED` off).
 * Default `true`. Solo se desactiva con `false` / `0` / `off`.
 */
export function requireLoginForShop(): boolean {
  const raw = (process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP ?? '').trim().toLowerCase();
  if (raw === 'false' || raw === '0' || raw === 'off') return false;
  return true;
}

// Valores propuestos por la guía 02 §4.1 (Chrome 124 Android); deben verificarse contra tráfico real.
/**
 * User-Agent oficial, inmutable durante toda la sesión (incluido attest: `x-dp` guarda su hash).
 *  - Debe parecer navegador y contener `OFFICIAL_APP_UA`.
 *  - Sin `; wv)` ni tokens de WebView. PROHIBIDO okhttp / Dart (403 vacío).
 */
export const OFFICIAL_USER_AGENT =
  'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  `Chrome/124.0.0.0 Mobile Safari/537.36 ${OFFICIAL_APP_UA}/${APP_VERSION_NAME}`;

/** Subcadenas prohibidas en el User-Agent (el middleware las bloquea). */
export const FORBIDDEN_USER_AGENT_TOKENS = ['okhttp', 'dart'] as const;

/**
 * Cabeceras "de navegador" obligatorias en todo REST `/api/*` y GraphQL
 * (si faltan, `nonWebFlowEvidence` marca `suspect` y se activa el poison operativo).
 * Coherentes con el UA Chrome 124 de arriba.
 */
export const BROWSER_HEADERS = {
  Accept: 'application/json',
  'Accept-Language': 'es-ES,es;q=0.9',
  'Sec-Fetch-Dest': 'empty',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'same-origin',
  'sec-ch-ua': '"Chromium";v="124", "Not-A.Brand";v="99"',
  'sec-ch-ua-mobile': '?1',
  'sec-ch-ua-platform': '"Android"',
} as const;

/** Nombres de cabeceras de seguridad propias del backend (2.1). */
export const HEADER_NAMES = {
  userAgent: 'User-Agent',
  authorization: 'Authorization',
  /** JWT device-pass devuelto por attest. */
  devicePass: 'x-dp',
  /** JWT human-pass (login/registro o human-pass/renew). También es la clave `w0.`. */
  humanPass: 'x-cs',
  /** Solo con x-dp t=4 (app-key): firma PoP KM-CERO-POP/1. */
  popTimestamp: 'x-dp-ts',
  popNonce: 'x-dp-nonce',
  popContentSha256: 'x-dp-content-sha256',
  popProof: 'x-dp-proof',
} as const;

/** Rate limits documentados (req/min) a título informativo. */
export const RATE_LIMITS_PER_MIN = {
  meta: 120,
  attestGet: 30,
  attestPost: 20,
  captchaIp: 10,
  captchaFp: 15,
  humanPassRenew: 8,
  purchaseIntent: 20,
  sync: 60,
  uploadImage: 60,
  dispatcherOfflineFulfill: 60,
  logClientError: 30,
} as const;

/** Límite de body del POST attest (16 KB). */
export const ATTEST_MAX_BODY_BYTES = 16 * 1024;

/** Valida que un User-Agent cumpla las reglas de la sección 2.1. */
export function isValidOfficialUserAgent(ua: string): boolean {
  const lower = ua.toLowerCase();
  return (
    ua.includes(OFFICIAL_APP_UA) &&
    ua.startsWith('Mozilla/5.0') &&
    !FORBIDDEN_USER_AGENT_TOKENS.some((t) => lower.includes(t))
  );
}

export interface BuildHeadersOptions {
  /** JWT de sesión (`Authorization: Bearer <JWT>`). */
  jwt?: string | null;
  /** JWT device-pass (`x-dp`). */
  devicePass?: string | null;
  /** JWT human-pass (`x-cs`). */
  humanPass?: string | null;
  /** Añade `Content-Type: application/json`. */
  json?: boolean;
  /** Cabeceras adicionales (p. ej. PoP). */
  extra?: Record<string, string>;
}

/**
 * Construye las cabeceras comunes (UA + navegador fijos). PoP (x-dp-*) se añade en
 * `httpClient.ts` vía `buildPopHeaders` (src/security/pop.ts).
 */
export function buildHeaders(opts: BuildHeadersOptions = {}): Record<string, string> {
  const headers: Record<string, string> = {
    [HEADER_NAMES.userAgent]: OFFICIAL_USER_AGENT,
    ...BROWSER_HEADERS,
  };
  if (opts.json) headers['Content-Type'] = 'application/json';
  if (opts.jwt) headers[HEADER_NAMES.authorization] = `Bearer ${opts.jwt}`;
  if (opts.devicePass) headers[HEADER_NAMES.devicePass] = opts.devicePass;
  if (opts.humanPass) headers[HEADER_NAMES.humanPass] = opts.humanPass;
  if (opts.extra) Object.assign(headers, opts.extra);
  return headers;
}
