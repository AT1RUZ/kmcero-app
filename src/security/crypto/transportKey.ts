/**
 * Clave de transporte de `GET /api/client/meta` (OPAQUE_ALIAS_TRANSPORT_KEY, 01 §2.2).
 * Es ofuscación de transporte, no un secreto: el servidor la comparte con la web.
 * Se guarda XOR 0x23 (paridad con kmcero-despachador src/crypto/keys.ts) para no dejarla
 * en texto plano en el bundle. Nunca loguear el valor de retorno.
 */

const ALIAS_TRANSPORT_KEY_OBFUSCATED = new Uint8Array([
  0x42, 0x14, 0x68, 0x52, 0x11, 0x79, 0x13, 0x53, 0x71, 0x1a, 0x4e, 0x77, 0x17, 0x54, 0x7b, 0x12, 0x4d,
  0x69, 0x15, 0x41, 0x75, 0x10, 0x50, 0x67,
]);

const OBFUSCATION_XOR = 0x23;

let cached: string | null = null;

export function getAliasTransportKey(): string {
  if (cached !== null) return cached;
  let out = '';
  for (let i = 0; i < ALIAS_TRANSPORT_KEY_OBFUSCATED.length; i++) {
    out += String.fromCharCode(ALIAS_TRANSPORT_KEY_OBFUSCATED[i]! ^ OBFUSCATION_XOR);
  }
  cached = out;
  return cached;
}
