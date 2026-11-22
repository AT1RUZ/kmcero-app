/**
 * Error para funcionalidad que requiere piezas fuera de esta capa JS.
 * Hoy solo aplica a la firma con la clave EC P-256 del Keystore (PoP `t=4` y attest
 * `app-key`), que necesita el módulo nativo `modules/kmcero-keystore` descrito en
 * app-oficial-expo/04-implementacion-expo-pantallas-y-nativos.md §5.13 y un development build.
 *
 * Las antiguas funciones stub se sustituyeron por implementaciones reales:
 *  - w0Encrypt / w0Decrypt      -> src/security/crypto/w0.ts
 *  - fetchClientMeta            -> src/api/metaStore.ts
 *  - solveAltchaChallenge       -> src/api/purchase.ts (solver en src/security/crypto/altcha.ts)
 *  - attestApp                  -> src/api/attest.ts
 *  - signPopHeaders             -> src/security/pop.ts (firma detrás de `PopSigner`)
 */

export class NotImplementedError extends Error {
  constructor(feature: string, reference: string) {
    super(`No implementado: ${feature}. Ver ${reference}.`);
    this.name = 'NotImplementedError';
    Object.setPrototypeOf(this, NotImplementedError.prototype);
  }
}
