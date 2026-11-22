/**
 * Núcleo del formato opaco `w0.` sin dependencias Expo (testable en Node).
 *
 * Formato: `w0.` + base64url(nonce[16] || cipher), con
 *   keystream_i = SHA-256( utf8("k0|" + keyMaterial.trim() + "|") || nonce || uint32_be(i) )
 *   cipher = plain XOR keystream
 * Compatible con lib/altcha/wrap.ts del servidor (03 §5.4).
 *
 * Basado en kmcero-despachador src/crypto/w0Algorithm.ts con dos cambios a favor de la guía:
 *  - la clave se recorta con `.trim()` antes de derivar el keystream;
 *  - `unwrap` lanza `OpaqueCryptoError` ante datos inválidos (no devuelve '' ni passthrough).
 */

import { base64UrlToBytes, bytesToBase64Url, bytesToUtf8, concatBytes, utf8ToBytes } from './encoding';
import { sha256Bytes } from './sha256';

export const W0_PREFIX = 'w0.';
/** Formato AES-GCM mencionado en el README de la guía; su algoritmo no está especificado. */
export const W1_PREFIX = 'w1.';
export const W0_NONCE_LEN = 16;
/** nonce (16) + al menos 1 byte cifrado. */
export const W0_MIN_PACKED_LEN = W0_NONCE_LEN + 1;

export type OpaqueCryptoErrorCode =
  | 'missing_key'
  | 'invalid_nonce'
  | 'unsupported_format'
  | 'w1_unsupported'
  | 'invalid_base64'
  | 'truncated';

export class OpaqueCryptoError extends Error {
  readonly code: OpaqueCryptoErrorCode;

  constructor(code: OpaqueCryptoErrorCode, message: string) {
    super(message);
    this.name = 'OpaqueCryptoError';
    this.code = code;
    Object.setPrototypeOf(this, OpaqueCryptoError.prototype);
  }
}

export type RandomBytes = (count: number) => Uint8Array;

export type WrapW0Options = {
  /** Nonce fijo de 16 bytes (solo tests). */
  nonce?: Uint8Array;
  randomBytes?: RandomBytes;
};

export type OpaqueFormat = 'w0' | 'w1' | 'unknown';

export function detectOpaqueFormat(value: string): OpaqueFormat {
  const raw = value.trim();
  if (raw.startsWith(W0_PREFIX)) return 'w0';
  if (raw.startsWith(W1_PREFIX)) return 'w1';
  return 'unknown';
}

function requireKey(keyMaterial: string): string {
  const trimmed = typeof keyMaterial === 'string' ? keyMaterial.trim() : '';
  if (!trimmed) throw new OpaqueCryptoError('missing_key', 'w0: falta la clave de cifrado');
  return trimmed;
}

function counterBe(counter: number): Uint8Array {
  const cb = new Uint8Array(4);
  cb[0] = (counter >>> 24) & 0xff;
  cb[1] = (counter >>> 16) & 0xff;
  cb[2] = (counter >>> 8) & 0xff;
  cb[3] = counter & 0xff;
  return cb;
}

/** XOR con el keystream w0 (cifra y descifra). `keyMaterial` se recorta internamente. */
export function w0Xor(data: Uint8Array, nonce: Uint8Array, keyMaterial: string): Uint8Array {
  if (nonce.length !== W0_NONCE_LEN) {
    throw new OpaqueCryptoError('invalid_nonce', `w0: el nonce debe tener ${W0_NONCE_LEN} bytes`);
  }
  const prefix = utf8ToBytes(`k0|${requireKey(keyMaterial)}|`);
  const result = new Uint8Array(data.length);
  let offset = 0;
  let counter = 0;
  while (offset < data.length) {
    const block = sha256Bytes(concatBytes(prefix, nonce, counterBe(counter)));
    const n = Math.min(32, data.length - offset);
    for (let i = 0; i < n; i++) result[offset + i] = data[offset + i]! ^ block[i]!;
    offset += n;
    counter += 1;
  }
  return result;
}

export function wrapW0With(plaintext: string, keyMaterial: string, options: WrapW0Options): string {
  requireKey(keyMaterial);
  let nonce = options.nonce;
  if (!nonce) {
    if (!options.randomBytes) throw new OpaqueCryptoError('invalid_nonce', 'w0: falta nonce o randomBytes');
    nonce = options.randomBytes(W0_NONCE_LEN);
  }
  const cipher = w0Xor(utf8ToBytes(plaintext), nonce, keyMaterial);
  return `${W0_PREFIX}${bytesToBase64Url(concatBytes(nonce, cipher))}`;
}

export function unwrapW0(wrapped: string, keyMaterial: string): string {
  requireKey(keyMaterial);
  const raw = typeof wrapped === 'string' ? wrapped.trim() : '';
  const format = detectOpaqueFormat(raw);
  if (format === 'w1') {
    throw new OpaqueCryptoError(
      'w1_unsupported',
      'Formato opaco w1. (AES-GCM) no soportado: la guía no especifica su derivación de clave ni nonce',
    );
  }
  if (format !== 'w0') {
    throw new OpaqueCryptoError('unsupported_format', `Formato opaco no soportado: ${raw.slice(0, 6)}`);
  }

  let packed: Uint8Array;
  try {
    packed = base64UrlToBytes(raw.slice(W0_PREFIX.length));
  } catch {
    throw new OpaqueCryptoError('invalid_base64', 'w0: base64url inválido');
  }
  if (packed.length < W0_MIN_PACKED_LEN) {
    throw new OpaqueCryptoError('truncated', 'w0: sobre truncado');
  }
  const nonce = packed.subarray(0, W0_NONCE_LEN);
  const cipher = packed.subarray(W0_NONCE_LEN);
  return bytesToUtf8(w0Xor(cipher, nonce, keyMaterial));
}
