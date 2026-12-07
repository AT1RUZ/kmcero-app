import { pbkdf2Sync, randomBytes } from 'crypto';

import { utf8ToBytes } from './encoding';
import {
  getPbkdf2Backend,
  pbkdf2Sha256Fast,
  recommendedAltchaYieldEvery,
  resetPbkdf2BackendCache,
} from './pbkdf2Fast';
import { pbkdf2Sha256 } from './sha256';

describe('pbkdf2Fast', () => {
  afterEach(() => {
    resetPbkdf2BackendCache();
  });

  it('en Jest usa backend node (crypto nativo)', () => {
    expect(getPbkdf2Backend()).toBe('node');
    expect(recommendedAltchaYieldEvery()).toBeGreaterThanOrEqual(10);
  });

  it('coincide con node:crypto y con JS puro', async () => {
    const password = utf8ToBytes('pwd-altcha');
    const salt = utf8ToBytes('salt-altcha-16b');
    const iterations = 64;
    const keyLength = 32;
    const expected = pbkdf2Sync(password, salt, iterations, keyLength, 'sha256');

    const fast = await pbkdf2Sha256Fast(password, salt, iterations, keyLength);
    const js = pbkdf2Sha256(password, salt, iterations, keyLength);

    expect(Buffer.from(fast).equals(expected)).toBe(true);
    expect(Buffer.from(js).equals(expected)).toBe(true);
  });

  it('modo uint32 ALTCHA (nonce||counter) coincide con node', async () => {
    const nonce = randomBytes(16);
    const salt = randomBytes(16);
    const counter = 42;
    const cost = 800;
    const pwd = Buffer.alloc(20);
    nonce.copy(pwd);
    pwd.writeUInt32BE(counter, 16);

    const expected = pbkdf2Sync(pwd, salt, cost, 32, 'sha256');
    const fast = await pbkdf2Sha256Fast(new Uint8Array(pwd), new Uint8Array(salt), cost, 32);
    expect(Buffer.from(fast).equals(expected)).toBe(true);
  });

  it('JS forzado sigue siendo correcto (fallback Hermes)', async () => {
    resetPbkdf2BackendCache('js');
    const password = utf8ToBytes('fallback');
    const salt = utf8ToBytes('salt-fallback!!');
    const expected = pbkdf2Sync(password, salt, 12, 32, 'sha256');
    const out = await pbkdf2Sha256Fast(password, salt, 12, 32);
    expect(Buffer.from(out).equals(expected)).toBe(true);
    expect(recommendedAltchaYieldEvery()).toBe(2);
  });

  it('micro-benchmark: node cost=800 × 20 intentos suele ser << 1s', async () => {
    const salt = randomBytes(16);
    const pwd = Buffer.alloc(20);
    randomBytes(16).copy(pwd);
    const t0 = Date.now();
    for (let i = 0; i < 20; i++) {
      pwd.writeUInt32BE(i, 16);
      await pbkdf2Sha256Fast(new Uint8Array(pwd), new Uint8Array(salt), 800, 32);
    }
    const elapsed = Date.now() - t0;
    // Nativo Node ~0.3ms/intento; techo holgado para CI lentos.
    expect(elapsed).toBeLessThan(5_000);
  });
});
