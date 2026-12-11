/**
 * Clave pública de transporte para `GET /api/client/meta` (sobre `w0.`).
 *
 * Históricamente era `OPAQUE_ALIAS_TRANSPORT_KEY` embebida (ofuscada abajo).
 * El backend actual cifra meta con `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY`
 * (misma clave pública de bootstrap del contrato Transport V2 / `NEXT_PUBLIC_*`).
 *
 * No es un secreto de servidor: el cliente web también la recibe. Nunca loguear el valor.
 */

import { SecurityConfigError, isProductionAppEnv } from '../securityConfig';

const ALIAS_TRANSPORT_KEY_OBFUSCATED = new Uint8Array([
  0x42, 0x14, 0x68, 0x52, 0x11, 0x79, 0x13, 0x53, 0x71, 0x1a, 0x4e, 0x77, 0x17, 0x54, 0x7b, 0x12, 0x4d,
  0x69, 0x15, 0x41, 0x75, 0x10, 0x50, 0x67,
]);

const OBFUSCATION_XOR = 0x23;

/** Default de guía para `NEXT_PUBLIC_OPAQUE_WRAP_SALT` / w2 AES-GCM (solo fallback no-prod). */
export const GUIDE_OPAQUE_WRAP_SALT_DEFAULT = 'km-w2-2026-11-s7Qx9mNp';

let cachedLegacy: string | null = null;

function deobfuscateLegacyAliasKey(): string {
  if (cachedLegacy !== null) return cachedLegacy;
  let out = '';
  for (let i = 0; i < ALIAS_TRANSPORT_KEY_OBFUSCATED.length; i++) {
    out += String.fromCharCode(ALIAS_TRANSPORT_KEY_OBFUSCATED[i]! ^ OBFUSCATION_XOR);
  }
  cachedLegacy = out;
  return cachedLegacy;
}

/**
 * Clave legacy ofuscada (guía V1). Solo para tests / fallback local.
 * Contra producción actual ya no descifra meta.
 */
export function getLegacyAliasTransportKey(): string {
  return deobfuscateLegacyAliasKey();
}

function readBootstrapKeyFromEnv(): string {
  return (process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY ?? '').trim();
}

/**
 * True si hay clave de transporte explícita en env (la vigente contra prod).
 */
export function hasTransportBootstrapKeyFromEnv(): boolean {
  return readBootstrapKeyFromEnv().length > 0;
}

/** True si `EXPO_PUBLIC_OPAQUE_WRAP_SALT` está definida (sin leer/exponer el valor). */
export function hasOpaqueWrapSaltFromEnv(): boolean {
  return (process.env.EXPO_PUBLIC_OPAQUE_WRAP_SALT ?? '').trim().length > 0;
}

/**
 * Clave de transporte vigente.
 * Prioridad: `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY` → (solo APP_ENV≠production) legacy ofuscada.
 * En production sin env lanza `SecurityConfigError` con mensaje claro.
 */
export function getTransportBootstrapKey(): string {
  const fromEnv = readBootstrapKeyFromEnv();
  if (fromEnv) return fromEnv;
  if (!isProductionAppEnv()) return deobfuscateLegacyAliasKey();
  throw new SecurityConfigError(
    'EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY',
    'Falta EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY: clave pública para descifrar meta (w0) / bootstrap V2. ' +
      'Ponla en .env (misma que NEXT_PUBLIC_TRANSPORT_BOOTSTRAP_KEY del backend).',
  );
}

/** @deprecated Nombre histórico; usa getTransportBootstrapKey(). */
export function getAliasTransportKey(): string {
  return getTransportBootstrapKey();
}

/**
 * Sal de derivación AES-GCM `w2` (`EXPO_PUBLIC_OPAQUE_WRAP_SALT`).
 * Obligatoria en production; en no-prod cae al default de guía.
 */
export function getOpaqueWrapSalt(): string {
  const fromEnv = (process.env.EXPO_PUBLIC_OPAQUE_WRAP_SALT ?? '').trim();
  if (fromEnv) return fromEnv;
  if (!isProductionAppEnv()) return GUIDE_OPAQUE_WRAP_SALT_DEFAULT;
  throw new SecurityConfigError(
    'EXPO_PUBLIC_OPAQUE_WRAP_SALT',
    'Falta EXPO_PUBLIC_OPAQUE_WRAP_SALT: sal pública de envoltorio w2 (AES-GCM). ' +
      'Ponla en .env (misma que NEXT_PUBLIC_OPAQUE_WRAP_SALT del backend).',
  );
}
