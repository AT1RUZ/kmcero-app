/**
 * Tests de w0 (portados y ampliados desde kmcero-despachador src/crypto/w0.test.ts)
 * y de las primitivas SHA-256 / HMAC / PBKDF2 / base64url contra node:crypto.
 */

import { createHash, createHmac, pbkdf2Sync, randomBytes as nodeRandomBytes } from 'crypto';

import { base64UrlToBytes, bytesToBase64Url, bytesToHex, utf8ToBytes } from './encoding';
import { hmacSha256Bytes, pbkdf2Sha256, sha256Bytes } from './sha256';
import { getLegacyAliasTransportKey } from './transportKey';
import {
  OpaqueCryptoError,
  W0_MIN_PACKED_LEN,
  W0_NONCE_LEN,
  detectOpaqueFormat,
  unwrapW0,
  wrapW0With,
} from './w0Core';

const nodeRandom = (n: number) => new Uint8Array(nodeRandomBytes(n));

function fixedNonce(): Uint8Array {
  const nonce = new Uint8Array(W0_NONCE_LEN);
  for (let i = 0; i < W0_NONCE_LEN; i++) nonce[i] = i + 1;
  return nonce;
}

/** Implementación independiente del formato w0 con node:crypto, según la especificación de la guía. */
function referenceWrapW0(plaintext: string, key: string, nonce: Uint8Array): string {
  const plain = Buffer.from(plaintext, 'utf8');
  const out = Buffer.alloc(plain.length);
  for (let offset = 0, counter = 0; offset < plain.length; offset += 32, counter++) {
    const ctr = Buffer.alloc(4);
    ctr.writeUInt32BE(counter);
    const block = createHash('sha256')
      .update(Buffer.from(`k0|${key.trim()}|`, 'utf8'))
      .update(Buffer.from(nonce))
      .update(ctr)
      .digest();
    for (let i = 0; i < 32 && offset + i < plain.length; i++) out[offset + i] = plain[offset + i]! ^ block[i]!;
  }
  return `w0.${Buffer.concat([Buffer.from(nonce), out]).toString('base64url')}`;
}

function expectCryptoError(fn: () => unknown, code: OpaqueCryptoError['code']): void {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(OpaqueCryptoError);
    expect((err as OpaqueCryptoError).code).toBe(code);
    return;
  }
  throw new Error(`Se esperaba OpaqueCryptoError(${code})`);
}

describe('w0', () => {
  it('ida y vuelta con prefijo w0.', () => {
    const plain = '{"ok":true,"n":42}';
    const wrapped = wrapW0With(plain, 'test-key', { randomBytes: nodeRandom });
    expect(wrapped.startsWith('w0.')).toBe(true);
    expect(detectOpaqueFormat(wrapped)).toBe('w0');
    expect(unwrapW0(wrapped, 'test-key')).toBe(plain);
  });

  it('ida y vuelta con UTF-8 multibyte y textos de varios bloques', () => {
    const plain = 'ñandú €✓ '.repeat(40);
    const wrapped = wrapW0With(plain, 'clave', { randomBytes: nodeRandom });
    expect(unwrapW0(wrapped, 'clave')).toBe(plain);
  });

  it('mismo nonce produce el mismo sobre y coincide con la implementación de referencia', () => {
    const nonce = fixedNonce();
    const plain = 'hola-kmcero '.repeat(10);
    const a = wrapW0With(plain, 'test-key', { nonce });
    const b = wrapW0With(plain, 'test-key', { nonce });
    expect(a).toBe(b);
    expect(a).toBe(referenceWrapW0(plain, 'test-key', nonce));
  });

  it('el sobre tiene nonce de 16 bytes + longitud del texto', () => {
    const wrapped = wrapW0With('abc', 'k', { nonce: fixedNonce() });
    expect(base64UrlToBytes(wrapped.slice(3)).length).toBe(W0_NONCE_LEN + 3);
  });

  it('clave incorrecta no devuelve el texto plano', () => {
    const wrapped = wrapW0With('secret', 'key-a', { nonce: new Uint8Array(16).fill(7) });
    expect(unwrapW0(wrapped, 'key-b')).not.toBe('secret');
  });

  it('recorta la clave (trim) al derivar el keystream', () => {
    const nonce = fixedNonce();
    const wrapped = wrapW0With('payload', '  captcha-id \n', { nonce });
    expect(wrapped).toBe(wrapW0With('payload', 'captcha-id', { nonce }));
    expect(unwrapW0(wrapped, 'captcha-id')).toBe('payload');
    expect(unwrapW0(` ${wrapped} `, ' captcha-id ')).toBe('payload');
  });

  it('exige longitud mínima (nonce + 1 byte)', () => {
    expect(W0_MIN_PACKED_LEN).toBe(17);
    const onlyNonce = `w0.${bytesToBase64Url(new Uint8Array(16))}`;
    expectCryptoError(() => unwrapW0(onlyNonce, 'k'), 'truncated');
    expectCryptoError(() => unwrapW0('w0.', 'k'), 'truncated');
    const minimal = `w0.${bytesToBase64Url(new Uint8Array(17))}`;
    expect(() => unwrapW0(minimal, 'k')).not.toThrow();
  });

  it('lanza error ante datos inválidos (sin passthrough)', () => {
    expectCryptoError(() => unwrapW0('texto-plano', 'k'), 'unsupported_format');
    expectCryptoError(() => unwrapW0('', 'k'), 'unsupported_format');
    expectCryptoError(() => unwrapW0('w0.@@@@####$$$$%%%%^^^^', 'k'), 'invalid_base64');
    expectCryptoError(() => unwrapW0('w0.AAAAA', 'k'), 'invalid_base64');
  });

  it('detecta w1. y lanza un error claro', () => {
    expect(detectOpaqueFormat('w1.abc')).toBe('w1');
    expectCryptoError(() => unwrapW0('w1.AAAAAAAAAAAAAAAAAAAAAAAA', 'k'), 'w1_unsupported');
  });

  it('lanza error si falta la clave', () => {
    expectCryptoError(() => wrapW0With('x', '   ', { nonce: fixedNonce() }), 'missing_key');
    expectCryptoError(() => unwrapW0('w0.AAAA', ''), 'missing_key');
  });

  it('rechaza nonces de longitud incorrecta', () => {
    expectCryptoError(() => wrapW0With('x', 'k', { nonce: new Uint8Array(8) }), 'invalid_nonce');
  });
});

describe('clave de transporte legacy', () => {
  it('deofusca a la OPAQUE_ALIAS_TRANSPORT_KEY de la guía (24 caracteres)', () => {
    const key = getLegacyAliasTransportKey();
    expect(key).toHaveLength(24);
    expect(createHash('sha256').update(key).digest('hex')).toBe(
      '52715f04504789c77014924ef6ce3b406b8f1f08ae8d754c7763be488fafaebd',
    );
  });
});

describe('primitivas', () => {
  const samples = ['', 'abc', 'a'.repeat(55), 'a'.repeat(56), 'a'.repeat(64), 'ñ'.repeat(200)];

  it('sha256 coincide con node:crypto', () => {
    for (const s of samples) {
      expect(bytesToHex(sha256Bytes(utf8ToBytes(s)))).toBe(createHash('sha256').update(s, 'utf8').digest('hex'));
    }
  });

  it('hmac-sha256 coincide con node:crypto (clave corta y larga)', () => {
    for (const key of ['k', 'x'.repeat(100)]) {
      expect(bytesToHex(hmacSha256Bytes(utf8ToBytes(key), utf8ToBytes('mensaje')))).toBe(
        createHmac('sha256', key).update('mensaje').digest('hex'),
      );
    }
  });

  it('pbkdf2-sha256 coincide con node:crypto', () => {
    const out = pbkdf2Sha256(utf8ToBytes('pwd'), utf8ToBytes('salt'), 7, 48);
    expect(bytesToHex(out)).toBe(pbkdf2Sync('pwd', 'salt', 7, 48, 'sha256').toString('hex'));
  });

  it('base64url coincide con Buffer en ambos sentidos', () => {
    for (let len = 0; len < 20; len++) {
      const bytes = nodeRandom(len);
      const encoded = bytesToBase64Url(bytes);
      expect(encoded).toBe(Buffer.from(bytes).toString('base64url'));
      expect(Array.from(base64UrlToBytes(encoded))).toEqual(Array.from(bytes));
    }
  });
});
