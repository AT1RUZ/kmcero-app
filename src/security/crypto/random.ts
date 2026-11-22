import * as ExpoCrypto from 'expo-crypto';

import { bytesToBase64Url } from './encoding';

export function randomBytes(count: number): Uint8Array {
  return ExpoCrypto.getRandomBytes(count);
}

/** Cadena base64url aleatoria; 18 bytes producen 24 caracteres `[A-Za-z0-9_-]`. */
export function randomUrlSafeString(byteLen = 24): string {
  return bytesToBase64Url(randomBytes(byteLen));
}
