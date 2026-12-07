/**
 * PBKDF2-HMAC-SHA256 con backend más rápido disponible:
 *  1) node:crypto (Jest / Node)
 *  2) SubtleCrypto (web / algunos runtimes)
 *  3) KmceroKeystore nativo (dev/EAS build; OpenSSL/CommonCrypto vía JNI)
 *  4) JS puro optimizado (Hermes / Expo Go) — ~100–1000× más lento; solo fallback
 *
 * La lentitud de add-to-cart (~30–50s) venía del fallback JS con cost≈800 × N counters.
 */

import { pbkdf2Sha256 as pbkdf2Sha256Js } from './sha256';

export type Pbkdf2Backend = 'node' | 'subtle' | 'native' | 'js';

type NodePbkdf2 = {
  pbkdf2Sync: (
    password: Uint8Array,
    salt: Uint8Array,
    iterations: number,
    keylen: number,
    digest: string,
  ) => Buffer;
};

type NativePbkdf2Api = {
  isNativeAvailable(): boolean;
  hasPbkdf2HmacSha256(): boolean;
  pbkdf2HmacSha256(
    password: Uint8Array,
    salt: Uint8Array,
    iterations: number,
    keyLength?: number,
  ): Uint8Array;
};

let cachedBackend: Pbkdf2Backend | null = null;
let nodePbkdf2: NodePbkdf2['pbkdf2Sync'] | null | undefined;
let nativeApi: NativePbkdf2Api | null | undefined;

function tryLoadNodePbkdf2(): NodePbkdf2['pbkdf2Sync'] | null {
  if (nodePbkdf2 !== undefined) return nodePbkdf2;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodeCrypto = require('crypto') as NodePbkdf2;
    if (typeof nodeCrypto.pbkdf2Sync === 'function') {
      nodePbkdf2 = nodeCrypto.pbkdf2Sync.bind(nodeCrypto);
      return nodePbkdf2;
    }
  } catch {
    // React Native / Hermes: no hay módulo crypto de Node.
  }
  nodePbkdf2 = null;
  return null;
}

function tryLoadNativePbkdf2(): NativePbkdf2Api | null {
  if (nativeApi !== undefined) return nativeApi;
  try {
    // Lazy: evita tirar de RN en imports estáticos de tests puramente Node.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require('kmcero-keystore') as { KmceroKeystore: NativePbkdf2Api };
    nativeApi = mod.KmceroKeystore ?? null;
  } catch {
    nativeApi = null;
  }
  return nativeApi;
}

function hasSubtlePbkdf2(): boolean {
  const subtle = globalThis.crypto?.subtle;
  return Boolean(subtle && typeof subtle.importKey === 'function' && typeof subtle.deriveBits === 'function');
}

/** Backend preferido (cacheado). En tests se puede forzar con `resetPbkdf2BackendCache`. */
export function getPbkdf2Backend(): Pbkdf2Backend {
  if (cachedBackend) return cachedBackend;
  if (tryLoadNodePbkdf2()) {
    cachedBackend = 'node';
    return cachedBackend;
  }
  if (hasSubtlePbkdf2()) {
    cachedBackend = 'subtle';
    return cachedBackend;
  }
  const native = tryLoadNativePbkdf2();
  if (native?.isNativeAvailable() && native.hasPbkdf2HmacSha256()) {
    cachedBackend = 'native';
    return cachedBackend;
  }
  cachedBackend = 'js';
  return cachedBackend;
}

/** Solo para tests. */
export function resetPbkdf2BackendCache(force?: Pbkdf2Backend | null): void {
  cachedBackend = force === undefined ? null : force;
  if (force === null || force === undefined) {
    nodePbkdf2 = undefined;
    nativeApi = undefined;
  }
}

function asBufferSource(bytes: Uint8Array): BufferSource {
  // Copia a ArrayBuffer “propio” (evita SharedArrayBuffer / typings estrictos de DOM).
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

async function pbkdf2Subtle(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  keyLength: number,
): Promise<Uint8Array> {
  const subtle = globalThis.crypto!.subtle!;
  const key = await subtle.importKey('raw', asBufferSource(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits(
    { name: 'PBKDF2', salt: asBufferSource(salt), iterations, hash: 'SHA-256' },
    key,
    keyLength * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Deriva keyLength bytes con PBKDF2-HMAC-SHA256.
 * Preferir siempre esta API desde el solver ALTCHA (no el JS puro directo).
 */
export async function pbkdf2Sha256Fast(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  keyLength = 32,
): Promise<Uint8Array> {
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error('pbkdf2_invalid_iterations');
  if (!Number.isInteger(keyLength) || keyLength < 1) throw new Error('pbkdf2_invalid_key_length');

  const backend = getPbkdf2Backend();
  if (backend === 'node') {
    const sync = tryLoadNodePbkdf2()!;
    return new Uint8Array(sync(password, salt, iterations, keyLength, 'sha256'));
  }
  if (backend === 'subtle') {
    return pbkdf2Subtle(password, salt, iterations, keyLength);
  }
  if (backend === 'native') {
    const native = tryLoadNativePbkdf2();
    if (!native) throw new Error('pbkdf2_native_unavailable');
    return native.pbkdf2HmacSha256(password, salt, iterations, keyLength);
  }
  return pbkdf2Sha256Js(password, salt, iterations, keyLength);
}

/** Yield recomendado: con crypto nativo/node/subtle no hace falta ceder tan a menudo. */
export function recommendedAltchaYieldEvery(): number {
  const backend = getPbkdf2Backend();
  if (backend === 'js') return 2;
  if (backend === 'subtle') return 10;
  return 25;
}
