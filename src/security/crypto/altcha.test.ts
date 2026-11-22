import { createHash, pbkdf2Sync } from 'crypto';

import { AltchaError, asAltchaChallenge, solveAltcha, type AltchaV2Challenge } from './altcha';
import { unwrapW0, wrapW0With } from './w0Core';

function decodePayload(payloadB64: string): Record<string, unknown> {
  return JSON.parse(Buffer.from(payloadB64, 'base64').toString('utf8')) as Record<string, unknown>;
}

describe('solver ALTCHA', () => {
  it('resuelve un challenge v2 PBKDF2/SHA-256 generado localmente', async () => {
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
