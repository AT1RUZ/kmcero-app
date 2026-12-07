/**
 * SHA-256, HMAC-SHA256 y PBKDF2-HMAC-SHA256 en JS puro y síncrono
 * (03-implementacion-expo-nucleo.md §5.4).
 * - w0 / keystream: SHA-256 por bloque (expo-crypto no basta para el XOR stream).
 * - ALTCHA PoW: preferir `pbkdf2Sha256Fast` (nativo / Subtle / node). Este PBKDF2 JS
 *   es solo fallback (Hermes ~400ms/intento a cost=800) y reutiliza pads HMAC.
 */

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const H_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function rotr(n: number, x: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function sha256Bytes(message: Uint8Array): Uint8Array {
  const bitLenLow = (message.length * 8) >>> 0;
  const bitLenHigh = Math.floor(message.length / 0x20000000);
  const withOne = message.length + 1;
  const padLen = (withOne % 64 <= 56 ? 56 : 120) - (withOne % 64);
  const total = withOne + padLen + 8;
  const buf = new Uint8Array(total);
  buf.set(message);
  buf[message.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 8, bitLenHigh, false);
  view.setUint32(total - 4, bitLenLow, false);

  const H = new Uint32Array(H_INIT);
  const w = new Uint32Array(64);
  for (let i = 0; i < total; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const w15 = w[j - 15]!;
      const w2 = w[j - 2]!;
      const s0 = rotr(7, w15) ^ rotr(18, w15) ^ (w15 >>> 3);
      const s1 = rotr(17, w2) ^ rotr(19, w2) ^ (w2 >>> 10);
      w[j] = (w[j - 16]! + s0 + w[j - 7]! + s1) >>> 0;
    }
    let a = H[0]!;
    let b = H[1]!;
    let c = H[2]!;
    let d = H[3]!;
    let e = H[4]!;
    let f = H[5]!;
    let g = H[6]!;
    let h = H[7]!;
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[j]! + w[j]!) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0]! + a) >>> 0;
    H[1] = (H[1]! + b) >>> 0;
    H[2] = (H[2]! + c) >>> 0;
    H[3] = (H[3]! + d) >>> 0;
    H[4] = (H[4]! + e) >>> 0;
    H[5] = (H[5]! + f) >>> 0;
    H[6] = (H[6]! + g) >>> 0;
    H[7] = (H[7]! + h) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i]!, false);
  return out;
}

/** HMAC-SHA256 con pads de clave precomputados (evita rehacer XOR/alloc por iteración PBKDF2). */
type HmacSha256Ctx = {
  update: (data: Uint8Array) => Uint8Array;
};

function createHmacSha256(key: Uint8Array): HmacSha256Ctx {
  const block = 64;
  const k = key.length > block ? sha256Bytes(key) : key;
  const ipad = new Uint8Array(block);
  const opad = new Uint8Array(block);
  for (let i = 0; i < block; i++) {
    const b = i < k.length ? k[i]! : 0;
    ipad[i] = b ^ 0x36;
    opad[i] = b ^ 0x5c;
  }
  // Buffers reutilizados: el mensaje PBKDF2 es salt||INT o U (32 bytes).
  const inner = new Uint8Array(block + 256);
  inner.set(ipad);
  const outer = new Uint8Array(block + 32);
  outer.set(opad);
  return {
    update(data: Uint8Array): Uint8Array {
      if (data.length > 256) {
        const bigInner = new Uint8Array(block + data.length);
        bigInner.set(ipad);
        bigInner.set(data, block);
        outer.set(sha256Bytes(bigInner), block);
        return sha256Bytes(outer);
      }
      inner.set(data, block);
      outer.set(sha256Bytes(inner.subarray(0, block + data.length)), block);
      return sha256Bytes(outer);
    },
  };
}

export function hmacSha256Bytes(key: Uint8Array, data: Uint8Array): Uint8Array {
  return createHmacSha256(key).update(data);
}

export function pbkdf2Sha256(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  keyLength = 32,
): Uint8Array {
  if (!Number.isInteger(iterations) || iterations < 1) throw new Error('pbkdf2_invalid_iterations');
  const hmac = createHmacSha256(password);
  const blocks = Math.ceil(keyLength / 32);
  const out = new Uint8Array(blocks * 32);
  const saltBlock = new Uint8Array(salt.length + 4);
  saltBlock.set(salt);
  for (let block = 1; block <= blocks; block++) {
    saltBlock[salt.length] = (block >>> 24) & 0xff;
    saltBlock[salt.length + 1] = (block >>> 16) & 0xff;
    saltBlock[salt.length + 2] = (block >>> 8) & 0xff;
    saltBlock[salt.length + 3] = block & 0xff;
    let u = hmac.update(saltBlock);
    const t = new Uint8Array(u);
    for (let i = 1; i < iterations; i++) {
      u = hmac.update(u);
      for (let j = 0; j < 32; j++) t[j] = t[j]! ^ u[j]!;
    }
    out.set(t, (block - 1) * 32);
  }
  return out.slice(0, keyLength);
}
