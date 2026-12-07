/**
 * Material de atestación y entorno de app.
 *
 * Producción (camino principal):
 *  - Bootstrap HMAC: módulo nativo `kmcero-keystore` (BuildConfig / Info.plist vía
 *    `KMCERO_BOOTSTRAP_HMAC` en EAS — SIN prefijo EXPO_PUBLIC).
 *  - certSha256: `getSigningCertSha256Hex()` nativo (Android).
 *  - Attest por defecto: app-key (t=4) + PoP.
 *
 * Emergencia local (solo si APP_ENV !== 'production'):
 *  - EXPO_PUBLIC_DEV_APP_HMAC / EXPO_PUBLIC_DEV_CERT_SHA256
 *
 * Bypass attest (`X-App-Attest-Bypass` / EXPO_PUBLIC_*_BYPASS_TOKEN):
 *  TODO: no usar por ahora — desactivado con ENABLE_ATTEST_BYPASS = false.
 *  El código queda inerte; no se activa solo con .env ni con APP_ENV=development.
 */

export class SecurityConfigError extends Error {
  readonly variable: string;

  constructor(variable: string, message: string) {
    super(message);
    this.name = 'SecurityConfigError';
    this.variable = variable;
    Object.setPrototypeOf(this, SecurityConfigError.prototype);
  }
}

/**
 * Entorno lógico. Por defecto `production` (despliegue real es el camino principal).
 * En el bundle solo existe `EXPO_PUBLIC_APP_ENV` (Expo no embebe `APP_ENV`); `APP_ENV`
 * se acepta como respaldo para Node / Jest. Vacío o ausente → `production` (fail-safe).
 */
export function getAppEnv(): string {
  const raw = (process.env.EXPO_PUBLIC_APP_ENV ?? '').trim() || (process.env.APP_ENV ?? '').trim();
  return (raw || 'production').toLowerCase();
}

export function isProductionAppEnv(): boolean {
  return getAppEnv() === 'production';
}

/**
 * True solo fuera de producción (y, si aplica, en builds de desarrollo Metro).
 * En `APP_ENV=production` NUNCA se usan EXPO_PUBLIC_DEV_* (HMAC/cert de emergencia).
 */
export function allowDevSecurityFallbacks(): boolean {
  if (isProductionAppEnv()) return false;
  return true;
}

/**
 * Flag duro del bypass de attest (`X-App-Attest-Bypass`).
 * TODO: no usar por ahora — debe permanecer en `false`.
 * Cambiar a `true` NO basta con .env: hace falta editar este constante en código.
 */
export const ENABLE_ATTEST_BYPASS = false;

/**
 * Secreto HMAC legacy / bootstrap solo para Expo Go o emergencia local.
 * Deshabilitado si `APP_ENV=production`.
 */
export function getDevOnlyHmacSecret(): string {
  if (!allowDevSecurityFallbacks()) {
    throw new SecurityConfigError(
      'KMCERO_BOOTSTRAP_HMAC',
      'En producción el HMAC de bootstrap debe vivir en el módulo nativo (EAS KMCERO_BOOTSTRAP_HMAC), no en EXPO_PUBLIC_*.',
    );
  }
  const secret = (process.env.EXPO_PUBLIC_DEV_APP_HMAC ?? '').trim();
  if (!secret) {
    throw new SecurityConfigError(
      'EXPO_PUBLIC_DEV_APP_HMAC',
      'Falta EXPO_PUBLIC_DEV_APP_HMAC: solo emergencia local / Expo Go (APP_ENV≠production). ' +
        'Para producción usa EAS Secret KMCERO_BOOTSTRAP_HMAC + build nativo.',
    );
  }
  return secret;
}

/** @deprecated Usa getDevOnlyHmacSecret(); en prod el MAC se calcula en nativo. */
export function getLegacyHmacSecret(): string {
  return getDevOnlyHmacSecret();
}

/**
 * SHA-256 del cert de firma solo para emergencia local (Expo Go).
 * En producción / EAS build usar el módulo nativo.
 */
export function getDevOnlySigningCertSha256Hex(): string {
  if (!allowDevSecurityFallbacks()) {
    throw new SecurityConfigError(
      'native:getSigningCertSha256Hex',
      'En producción certSha256 debe salir del módulo nativo getSigningCertSha256Hex(), no de EXPO_PUBLIC_DEV_CERT_SHA256.',
    );
  }
  const cert = (process.env.EXPO_PUBLIC_DEV_CERT_SHA256 ?? '').trim().toLowerCase().replace(/:/g, '');
  if (!cert) {
    throw new SecurityConfigError(
      'EXPO_PUBLIC_DEV_CERT_SHA256',
      'Falta EXPO_PUBLIC_DEV_CERT_SHA256: solo emergencia local (APP_ENV≠production).',
    );
  }
  if (!/^[0-9a-f]{64}$/.test(cert)) {
    throw new SecurityConfigError(
      'EXPO_PUBLIC_DEV_CERT_SHA256',
      'EXPO_PUBLIC_DEV_CERT_SHA256 debe ser un SHA-256 de 64 caracteres hexadecimales.',
    );
  }
  return cert;
}

/** @deprecated Usa getDevOnlySigningCertSha256Hex() o el provider nativo. */
export function getSigningCertSha256Hex(): string {
  return getDevOnlySigningCertSha256Hex();
}

/**
 * Token de bypass de attest (`X-App-Attest-Bypass` / `APP_ATTEST_DEV_BYPASS_TOKEN` del server).
 *
 * TODO: no usar por ahora — con `ENABLE_ATTEST_BYPASS = false` siempre retorna null
 * (ni .env ni APP_ENV=development activan el header).
 *
 * Código de lectura de env conservado debajo (inerte) por si más adelante se reabre
 * el flag en código a propósito. Prioridad histórica:
 * `EXPO_PUBLIC_DISPATCHER_BYPASS_TOKEN` → `EXPO_PUBLIC_DEV_BYPASS_TOKEN`.
 */
export function getDevAttestBypassToken(): string | null {
  // TODO: no usar por ahora — bypass attest desactivado por completo.
  if (!ENABLE_ATTEST_BYPASS) return null;

  // Inerte mientras ENABLE_ATTEST_BYPASS === false (no alcanzable sin editar código):
  if (isProductionAppEnv()) return null;
  const dispatcher = (process.env.EXPO_PUBLIC_DISPATCHER_BYPASS_TOKEN ?? '').trim();
  if (dispatcher) return dispatcher;
  const legacy = (process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN ?? '').trim();
  return legacy || null;
}
