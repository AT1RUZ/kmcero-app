import { createHash, pbkdf2Sync, randomBytes } from 'crypto';

import {
  AltchaError,
  asAltchaChallenge,
  detectAltchaV2Mode,
  solveAltcha,
  type AltchaV2Challenge,
} from './altcha';
import { unwrapW0, wrapW0With } from './w0Core';

function decodePayload(payloadB64: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(payloadB64, 'base64').toString('utf8')) as Record<string, unknown>;
}

/** Replica altcha-lib v2: password = nonceBytes || uint32BE(counter). */
function pbkdf2V2Uint32(nonceHex: string, saltHex: string, counter: number, cost: number, keyLength = 32): string {
  const nonce = Buffer.from(nonceHex, 'hex');
  const pwd = Buffer.alloc(nonce.length + 4);
  nonce.copy(pwd);
  pwd.writeUInt32BE(counter, nonce.length);
  return pbkdf2Sync(pwd, Buffer.from(saltHex, 'hex'), cost, keyLength, 'sha256').toString('hex');
}

describe('solver ALTCHA', () => {
  it('resuelve un challenge v2 legacy (string + salt base64url)', async () => {
    const nonce = 'n0nce-local';
    const salt = Buffer.from('salt-local-1234').toString('base64url');
    const secretCounter = 37;
    const cost = 3;
    const derived = pbkdf2Sync(`${nonce}${secretCounter}`, Buffer.from(salt, 'base64url'), cost, 32, 'sha256').toString('hex');
    const challenge: AltchaV2Challenge = {
      parameters: { algorithm: 'PBKDF2/SHA-256', nonce, salt, keyPrefix: derived.slice(0, 8), cost, keyLength: 32 },
      signature: 'firma-hmac',
    };

    const solution = await solveAltcha(asAltchaChallenge(challenge), { yieldEvery: 0 });
    expect(solution.counter).toBe(secretCounter);
    const payload = decodePayload(solution.payloadB64);
    expect(payload.challenge).toEqual(challenge);
    expect((payload.solution as { derivedKey: string }).derivedKey).toBe(derived);
    expect((payload.solution as { counter: number }).counter).toBe(secretCounter);
  });

  it('resuelve altcha-lib v2 (nonce/salt hex + counter uint32 BE), tipico cost/prefix', async () => {
    const nonce = randomBytes(16).toString('hex');
    const salt = randomBytes(16).toString('hex');
    const secretCounter = 73;
    const cost = 8;
    const derived = pbkdf2V2Uint32(nonce, salt, secretCounter, cost);
    const keyPrefix = derived.slice(0, 32); // 16 bytes = default keyPrefixLength
    const challenge: AltchaV2Challenge = {
      parameters: {
        algorithm: 'PBKDF2/SHA-256',
        nonce,
        salt,
        keyPrefix,
        cost,
        keyLength: 32,
      },
      signature: 'firma-hmac-v2',
    };

    const progress: Array<{ attempts: number; counter: number }> = [];
    const solution = await solveAltcha(asAltchaChallenge(challenge), {
      yieldEvery: 0,
      onProgress: (p) => progress.push({ attempts: p.attempts, counter: p.counter }),
    });
    expect(solution.counter).toBe(secretCounter);
    expect(solution.attempts).toBe(secretCounter + 1);
    expect(solution.mode).toBe('uint32');
    expect((decodePayload(solution.payloadB64).solution as { derivedKey: string }).derivedKey).toBe(derived);
    expect(progress.length).toBeGreaterThan(0);
  });

  it('detecta modo uint32 vs string segun nonce/salt', () => {
    expect(
      detectAltchaV2Mode({
        algorithm: 'PBKDF2/SHA-256',
        nonce: 'ab'.repeat(16),
        salt: 'cd'.repeat(16),
        keyPrefix: '00',
        cost: 800,
      }),
    ).toBe('uint32');
    expect(
      detectAltchaV2Mode({
        algorithm: 'PBKDF2/SHA-256',
        nonce: 'n0nce-local',
        salt: Buffer.from('salt').toString('base64url'),
        keyPrefix: '00',
        cost: 800,
      }),
    ).toBe('string');
  });

  it('resuelve cost=800 (ALTCHA_CART tipico) con counter bajo en modo uint32', async () => {
    const nonce = randomBytes(16).toString('hex');
    const salt = randomBytes(16).toString('hex');
    const secretCounter = 2;
    const cost = 800;
    const derived = pbkdf2V2Uint32(nonce, salt, secretCounter, cost);
    const challenge: AltchaV2Challenge = {
      parameters: {
        algorithm: 'PBKDF2/SHA-256',
        nonce,
        salt,
        keyPrefix: derived.slice(0, 32),
        cost,
        keyLength: 32,
      },
      signature: 'sig-cost800',
    };
    const t0 = Date.now();
    const solution = await solveAltcha(asAltchaChallenge(challenge), { yieldEvery: 0 });
    expect(solution.counter).toBe(secretCounter);
    expect(solution.mode).toBe('uint32');
    // Con backend node/native: ~ms. Techo holgado por si CI cae a JS.
    expect(Date.now() - t0).toBeLessThan(15_000);
  });

  it('con backend node, cost=800 × ~80 intentos debe quedar cerca de web (<5s)', async () => {
    const nonce = randomBytes(16).toString('hex');
    const salt = randomBytes(16).toString('hex');
    const secretCounter = 82;
    const cost = 800;
    const derived = pbkdf2V2Uint32(nonce, salt, secretCounter, cost);
    const challenge: AltchaV2Challenge = {
      parameters: {
        algorithm: 'PBKDF2/SHA-256',
        nonce,
        salt,
        keyPrefix: derived.slice(0, 8),
        cost,
        keyLength: 32,
      },
      signature: 'sig-perf',
    };
    const t0 = Date.now();
    const solution = await solveAltcha(asAltchaChallenge(challenge), { yieldEvery: 0 });
    expect(solution.counter).toBe(secretCounter);
    const elapsed = Date.now() - t0;
    // Objetivo producto: pocos segundos (web ~2s). Node nativo suele ser <200ms.
    expect(elapsed).toBeLessThan(5_000);
  });

  it('usa counterHint como tope de busqueda y respeta cost tipico de cart', async () => {
    const nonce = randomBytes(16).toString('hex');
    const salt = randomBytes(16).toString('hex');
    const secretCounter = 12;
    const cost = 32; // cost moderado para test rapido; servidor cart usa ~800
    const derived = pbkdf2V2Uint32(nonce, salt, secretCounter, cost);
    const challenge: AltchaV2Challenge = {
      parameters: {
        algorithm: 'PBKDF2/SHA-256',
        nonce,
        salt,
        keyPrefix: derived.slice(0, 32),
        cost,
        keyLength: 32,
        counter: 20, // hint/max del servidor
      },
      signature: 'sig',
    };
    const solution = await solveAltcha(asAltchaChallenge(challenge), { yieldEvery: 0 });
    expect(solution.counter).toBe(secretCounter);

    await expect(
      solveAltcha(
        {
          parameters: { ...challenge.parameters, counter: 5, keyPrefix: derived.slice(0, 32) },
          signature: 'sig',
        },
        { yieldEvery: 0 },
      ),
    ).rejects.toMatchObject({ code: 'solution_not_found' });
  });

  it('resuelve un challenge plano SHA-256(salt + n) generado localmente', async () => {
    const salt = 'abc123?expires=1795142400';
    const number = 142;
    const challenge = {
      algorithm: 'SHA-256',
      challenge: createHash('sha256').update(`${salt}${number}`).digest('hex'),
      maxnumber: 180,
      salt,
      signature: 'firma',
    };
    const solution = await solveAltcha(asAltchaChallenge(challenge), { yieldEvery: 0 });
    expect(solution.counter).toBe(number);
    expect(decodePayload(solution.payloadB64)).toEqual({
      algorithm: 'SHA-256',
      challenge: challenge.challenge,
      number,
      salt,
      signature: 'firma',
    });
  });

  it('acepta el challenge anidado en `{ challenge: {...} }`', () => {
    const inner = { algorithm: 'SHA-256', challenge: 'ab', salt: 's', signature: 'x' };
    expect(asAltchaChallenge({ challenge: inner })).toEqual(inner);
  });

  it('lanza error ante formato desconocido o sin solución', async () => {
    expect(() => asAltchaChallenge({ foo: 1 })).toThrow(AltchaError);
    await expect(
      solveAltcha({ algorithm: 'SHA-256', challenge: 'ff'.repeat(32), salt: 's', signature: 'x', maxnumber: 5 }, { yieldEvery: 0 }),
    ).rejects.toMatchObject({ code: 'solution_not_found' });
  });

  it('el cx (w0 de la solución con x-cs) se descifra con la misma clave', async () => {
    const salt = 'cx-salt';
    const challenge = {
      algorithm: 'SHA-256',
      challenge: createHash('sha256').update(`${salt}3`).digest('hex'),
      salt,
      signature: 'sig',
    };
    const { payloadB64 } = await solveAltcha(challenge, { yieldEvery: 0 });
    const humanPass = 'eyJhbGciOiJIUzI1NiJ9.e30.firma';
    const cx = wrapW0With(payloadB64, humanPass, { nonce: new Uint8Array(16).fill(9) });
    expect(cx.startsWith('w0.')).toBe(true);
    expect(unwrapW0(cx, humanPass)).toBe(payloadB64);
  });
});
