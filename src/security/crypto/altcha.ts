/**
 * Solver ALTCHA del challenge devuelto por `GET sync` (03 §5.4, 01 §2.2).
 * Soporta los dos formatos que puede emitir altcha-lib:
 *  - v2 `{ parameters: { algorithm, nonce, salt, keyPrefix, cost, keyLength?, counter? }, signature }`
 *    (PBKDF2/SHA-256 sobre `${nonce}${counter}` con salt base64url);
 *  - plano `{ algorithm, challenge, salt, signature, maxnumber? }` (SHA-256 de `${salt}${n}`).
 * Devuelve el payload ALTCHA en base64 estándar; `cx` = w0(payload, humanPass) lo construye la capa API.
 */

import { base64UrlToBytes, bytesToBase64, bytesToHex, utf8ToBytes } from './encoding';
import { pbkdf2Sha256, sha256Bytes } from './sha256';

export interface AltchaV2Parameters {
  algorithm: string;
  nonce: string;
  salt: string;
  keyPrefix: string;
  cost: number;
  keyLength?: number;
  counter?: number;
  [key: string]: unknown;
}

export interface AltchaV2Challenge {
  parameters: AltchaV2Parameters;
  signature: string;
}

export interface AltchaFlatChallenge {
  algorithm: string;
  challenge: string;
  salt: string;
  signature: string;
  maxnumber?: number;
}

export type AltchaSolvableChallenge = AltchaV2Challenge | AltchaFlatChallenge;

export interface AltchaSolution {
  /** JSON de la solución codificado en base64 estándar (lo que se cifra como `cx`). */
  payloadB64: string;
  /** Contador (v2) o número (plano) encontrado. */
  counter: number;
  timeMs: number;
}

export class AltchaError extends Error {
  readonly code: 'unsupported_format' | 'solution_not_found';

  constructor(code: AltchaError['code'], message: string) {
    super(message);
    this.name = 'AltchaError';
    this.code = code;
    Object.setPrototypeOf(this, AltchaError.prototype);
  }
}

export interface SolveAltchaOptions {
  /** Cede el hilo cada N iteraciones para no congelar la UI (0 = nunca). */
  yieldEvery?: number;
  now?: () => number;
}

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Normaliza el JSON descifrado de `sync` a uno de los dos formatos soportados. */
export function asAltchaChallenge(raw: unknown): AltchaSolvableChallenge {
  if (isRecord(raw) && isRecord(raw.challenge) && !('parameters' in raw)) {
    return asAltchaChallenge(raw.challenge);
  }
  if (isRecord(raw) && isRecord(raw.parameters) && typeof raw.signature === 'string') {
    const p = raw.parameters;
    if (
      typeof p.nonce === 'string' &&
      typeof p.salt === 'string' &&
      typeof p.keyPrefix === 'string' &&
      typeof p.cost === 'number'
    ) {
      return raw as unknown as AltchaV2Challenge;
    }
  }
  if (
    isRecord(raw) &&
    typeof raw.algorithm === 'string' &&
    typeof raw.challenge === 'string' &&
    typeof raw.salt === 'string' &&
    typeof raw.signature === 'string'
  ) {
    return raw as unknown as AltchaFlatChallenge;
  }
  throw new AltchaError('unsupported_format', 'Formato de challenge ALTCHA no reconocido');
}

export async function solveAltcha(
  challenge: AltchaSolvableChallenge,
  options: SolveAltchaOptions = {},
): Promise<AltchaSolution> {
  const now = options.now ?? Date.now;
  const start = now();

  if ('parameters' in challenge) {
    const params = challenge.parameters;
    const yieldEvery = options.yieldEvery ?? 10;
    const saltBytes = base64UrlToBytes(params.salt);
    const keyLength = params.keyLength ?? 32;
    const prefix = params.keyPrefix.toLowerCase();
    const maxAttempts = Math.max(params.counter ?? 200, 300) + 100;

    for (let counter = 0; counter <= maxAttempts; counter++) {
      if (yieldEvery > 0 && counter % yieldEvery === yieldEvery - 1) await yieldToEventLoop();
      const dkHex = bytesToHex(pbkdf2Sha256(utf8ToBytes(`${params.nonce}${counter}`), saltBytes, params.cost, keyLength));
      if (dkHex.startsWith(prefix)) {
        const timeMs = now() - start;
        const json = JSON.stringify({
          challenge: { parameters: params, signature: challenge.signature },
          solution: { counter, derivedKey: dkHex, time: timeMs },
        });
        return { payloadB64: bytesToBase64(utf8ToBytes(json)), counter, timeMs };
      }
    }
    throw new AltchaError('solution_not_found', 'No se encontró solución ALTCHA (v2)');
  }

  // Formato plano. La guía lo resuelve como SHA-256(salt + n) también cuando
  // `algorithm` es "PBKDF2/SHA-256"; se mantiene ese comportamiento.
  const algorithm = challenge.algorithm.toUpperCase();
  if (algorithm !== 'SHA-256' && algorithm !== 'PBKDF2/SHA-256') {
    throw new AltchaError('unsupported_format', `Algoritmo ALTCHA no soportado: ${challenge.algorithm}`);
  }
  const yieldEvery = options.yieldEvery ?? 500;
  const max = challenge.maxnumber ?? 100_000;
  const target = challenge.challenge.toLowerCase();
  for (let n = 0; n <= max; n++) {
    if (yieldEvery > 0 && n % yieldEvery === yieldEvery - 1) await yieldToEventLoop();
    if (bytesToHex(sha256Bytes(utf8ToBytes(`${challenge.salt}${n}`))) === target) {
      const json = JSON.stringify({
        algorithm: challenge.algorithm,
        challenge: challenge.challenge,
        number: n,
        salt: challenge.salt,
        signature: challenge.signature,
      });
      return { payloadB64: bytesToBase64(utf8ToBytes(json)), counter: n, timeMs: now() - start };
    }
  }
  throw new AltchaError('solution_not_found', 'No se encontró solución ALTCHA (plano)');
}
