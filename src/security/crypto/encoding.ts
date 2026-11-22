/**
 * Codificaciones sin dependencias Expo (testables en Node).
 * Base64 URL-safe sin padding: paridad con Android Base64.URL_SAFE | NO_WRAP | NO_PADDING
 * (portado de kmcero-despachador src/crypto/base64url.ts, con validación estricta de entrada).
 */

const TABLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const LOOKUP = (() => {
  const l = new Int16Array(256).fill(-1);
  for (let i = 0; i < TABLE.length; i++) l[TABLE.charCodeAt(i)] = i;
  return l;
})();

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export function utf8ToBytes(text: string): Uint8Array {
  return textEncoder.encode(text);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

/** Base64 estándar (con `+`, `/` y padding `=`). */
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += TABLE[(triple >> 18) & 63];
    out += TABLE[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? TABLE[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? TABLE[triple & 63] : '=';
  }
  return out;
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Decodifica base64url (acepta también base64 estándar y padding).
 * Lanza `Error('invalid_base64')` ante caracteres o longitudes imposibles.
 */
export function base64UrlToBytes(input: string): Uint8Array {
  const clean = input.replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
  if (clean.length % 4 === 1) throw new Error('invalid_base64');

  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    let triple = 0;
    let chars = 0;
    for (let j = 0; j < 4; j++) {
      const ch = clean.charCodeAt(i + j);
      if (Number.isNaN(ch)) {
        triple <<= 6;
        continue;
      }
      const v = ch < 256 ? LOOKUP[ch]! : -1;
      if (v < 0) throw new Error('invalid_base64');
      triple = (triple << 6) | v;
      chars++;
    }
    if (o < out.length) out[o++] = (triple >> 16) & 0xff;
    if (chars > 2 && o < out.length) out[o++] = (triple >> 8) & 0xff;
    if (chars > 3 && o < out.length) out[o++] = triple & 0xff;
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i]!.toString(16).padStart(2, '0');
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) throw new Error('invalid_hex');
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}
