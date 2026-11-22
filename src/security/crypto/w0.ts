/**
 * API w0 de la app: núcleo puro (`w0Core.ts`) + nonce aleatorio de expo-crypto.
 */

import { randomBytes } from './random';
import { unwrapW0, wrapW0With, type WrapW0Options } from './w0Core';

export function wrapOpaqueW0(plaintext: string, keyMaterial: string, options?: WrapW0Options): string {
  return wrapW0With(plaintext, keyMaterial, { randomBytes, ...options });
}

export function unwrapOpaqueW0(wrapped: string, keyMaterial: string): string {
  return unwrapW0(wrapped, keyMaterial);
}

/** Serializa a JSON y cifra con w0. */
export function w0Encrypt(plain: unknown, key: string): string {
  return wrapOpaqueW0(JSON.stringify(plain), key);
}

/** Descifra un sobre w0 y parsea el JSON resultante. Lanza si el sobre o el JSON son inválidos. */
export function w0Decrypt<T = unknown>(envelope: string, key: string): T {
  return JSON.parse(unwrapOpaqueW0(envelope, key)) as T;
}
