/**
 * Solver ALTCHA del challenge devuelto por `GET sync` (03 §5.4, 01 §2.2).
 * Soporta:
 *  - altcha-lib v2 `{ parameters, signature }` con nonce/salt hex y counter uint32 BE
 *    (password = nonceBytes || uint32BE(counter); `cost` = iteraciones PBKDF2);
 *  - legacy guía Expo: mismos parameters pero nonce texto + salt base64url y
 *    password UTF-8 `${nonce}${counter}` (counterMode string);
 *  - plano `{ algorithm, challenge, salt, signature, maxnumber? }` (SHA-256 de `${salt}${n}`).
 * Devuelve el payload ALTCHA en base64 estándar; `cx` = w0(payload, humanPass) lo construye la capa API.
 */

import { base64UrlToBytes, bytesToBase64, bytesToHex, hexToBytes, utf8ToBytes } from './encoding';
import { getPbkdf2Backend, pbkdf2Sha256Fast, recommendedAltchaYieldEvery } from './pbkdf2Fast';
import { sha256Bytes } from './sha256';

export interface AltchaV2Parameters {
  algorithm: string;
  nonce: string;
  salt: string;
  keyPrefix: string;
  cost: number;
  keyLength?: number;
  /** Tope/hint de búsqueda si el servidor lo incluye (no viene en altcha-lib v2 estándar). */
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

export type AltchaV2Mode = 'uint32' | 'string';

export interface AltchaProgress {
  attempts: number;
  counter: number;
  elapsedMs: number;
  cost: number;
  format: 'v2' | 'flat';
  mode?: AltchaV2Mode;
}

export interface AltchaSolution {
  /** JSON de la solución codificado en base64 estándar (lo que se cifra como `cx`). */
  payloadB64: string;
  /** Contador (v2) o número (plano) encontrado. */
  counter: number;
  timeMs: number;
  attempts: number;
  mode?: AltchaV2Mode;
}

export class AltchaError extends Error {
  readonly code: 'unsupported_format' | 'solution_not_found' | 'timeout' | 'aborted';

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
  /** Aborta si el PoW supera este tiempo (ms). */
  maxTimeMs?: number;
  signal?: AbortSignal;
  /** Progreso periódico (intentos / tiempo) para UI y logs. */
  onProgress?: (progress: AltchaProgress) => void;
  /** Cada cuántos intentos emitir onProgress (default 5). */
  progressEvery?: number;
  /** Forzar backend de PBKDF2 en logs/tests (si se omite, se detecta). */
  pbkdf2Backend?: string;
}

const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Hex par de longitud razonable (nonce/salt tipicos de altcha-lib v2: 32 chars). */
export function looksLikeHexBytes(value: string): boolean {
  return value.length >= 16 && value.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(value);
}

/**
 * altcha-lib v2 firma nonce/salt en hex y usa PasswordBuffer uint32.
 * La guía Expo legacy usa nonce texto + salt base64url + counter como string.
 */
export function detectAltchaV2Mode(params: AltchaV2Parameters): AltchaV2Mode {
  return looksLikeHexBytes(params.nonce) && looksLikeHexBytes(params.salt) ? 'uint32' : 'string';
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

function assertAltchaStillAllowed(options: SolveAltchaOptions, start: number, now: () => number): void {
  if (options.signal?.aborted) {
    throw new AltchaError('aborted', 'Resolución ALTCHA cancelada');
  }
  if (options.maxTimeMs !== undefined && now() - start > options.maxTimeMs) {
    throw new AltchaError('timeout', 'Tiempo de espera agotado resolviendo ALTCHA');
  }
}

function buildV2Password(mode: AltchaV2Mode, nonce: string, counter: number): Uint8Array {
  if (mode === 'uint32') {
    const nonceBytes = hexToBytes(nonce);
    const out = new Uint8Array(nonceBytes.length + 4);
    out.set(nonceBytes, 0);
    out[nonceBytes.length] = (counter >>> 24) & 0xff;
    out[nonceBytes.length + 1] = (counter >>> 16) & 0xff;
    out[nonceBytes.length + 2] = (counter >>> 8) & 0xff;
    out[nonceBytes.length + 3] = counter & 0xff;
    return out;
  }
  return utf8ToBytes(`${nonce}${counter}`);
}

function decodeV2Salt(mode: AltchaV2Mode, salt: string): Uint8Array {
  return mode === 'uint32' ? hexToBytes(salt) : base64UrlToBytes(salt);
}

function v2MaxAttempts(params: AltchaV2Parameters): number {
  // Si el servidor manda hint/max en `parameters.counter`, es el tope de búsqueda.
  // Sin hint: rango amplio (README cart ~60..180; docs altcha a veces miles) hasta timeout.
  if (typeof params.counter === 'number' && Number.isFinite(params.counter) && params.counter >= 0) {
    return Math.floor(params.counter);
  }
  return 2_000;
}

async function solveV2(
  challenge: AltchaV2Challenge,
  options: SolveAltchaOptions,
  now: () => number,
  start: number,
): Promise<AltchaSolution> {
  const params = challenge.parameters;
  const mode = detectAltchaV2Mode(params);
  const backend = options.pbkdf2Backend ?? getPbkdf2Backend();
  const yieldEvery = options.yieldEvery ?? recommendedAltchaYieldEvery();
  const progressEvery = options.progressEvery ?? Math.max(5, yieldEvery);
  const saltBytes = decodeV2Salt(mode, params.salt);
  const keyLength = params.keyLength ?? 32;
  const prefix = params.keyPrefix.toLowerCase();
  const maxAttempts = v2MaxAttempts(params);
  let lastYield = start;

  for (let counter = 0; counter <= maxAttempts; counter++) {
    assertAltchaStillAllowed(options, start, now);
    const attempts = counter + 1;
    const elapsedMs = now() - start;

    // Con crypto nativo/node el PoW es ms; ceder cada pocos intentos solo añade latencia artificial.
    // Con JS puro seguimos cediendo a menudo + tope de 200ms de CPU continua.
    const yieldDueToCount = yieldEvery > 0 && counter % yieldEvery === yieldEvery - 1;
    const yieldDueToTime =
      backend === 'js' && yieldEvery > 0 && elapsedMs - (lastYield - start) > 200;
    if (yieldDueToCount || yieldDueToTime) {
      await yieldToEventLoop();
      lastYield = now();
    }
    if (options.onProgress && (counter === 0 || attempts % progressEvery === 0)) {
      options.onProgress({ attempts, counter, elapsedMs, cost: params.cost, format: 'v2', mode });
    }

    const dkHex = bytesToHex(
      await pbkdf2Sha256Fast(
        buildV2Password(mode, params.nonce, counter),
        saltBytes,
        params.cost,
        keyLength,
      ),
    );
    if (dkHex.startsWith(prefix)) {
      const timeMs = now() - start;
      if (options.onProgress) {
        options.onProgress({ attempts, counter, elapsedMs: timeMs, cost: params.cost, format: 'v2', mode });
      }
      const json = JSON.stringify({
        challenge: { parameters: params, signature: challenge.signature },
        solution: { counter, derivedKey: dkHex, time: timeMs },
      });
      return { payloadB64: bytesToBase64(utf8ToBytes(json)), counter, timeMs, attempts, mode };
    }
  }
  throw new AltchaError('solution_not_found', 'No se encontró solución ALTCHA (v2)');
}

export async function solveAltcha(
  challenge: AltchaSolvableChallenge,
  options: SolveAltchaOptions = {},
): Promise<AltchaSolution> {
  const now = options.now ?? Date.now;
  const start = now();

  if ('parameters' in challenge) {
    return solveV2(challenge, options, now, start);
  }

  // Formato plano. La guía lo resuelve como SHA-256(salt + n) también cuando
  // `algorithm` es "PBKDF2/SHA-256"; se mantiene ese comportamiento.
  const algorithm = challenge.algorithm.toUpperCase();
  if (algorithm !== 'SHA-256' && algorithm !== 'PBKDF2/SHA-256') {
    throw new AltchaError('unsupported_format', `Algoritmo ALTCHA no soportado: ${challenge.algorithm}`);
  }
  const yieldEvery = options.yieldEvery ?? 500;
  const progressEvery = options.progressEvery ?? 500;
  const max = challenge.maxnumber ?? 100_000;
  const target = challenge.challenge.toLowerCase();
  for (let n = 0; n <= max; n++) {
    assertAltchaStillAllowed(options, start, now);
    const attempts = n + 1;
    if (yieldEvery > 0 && n % yieldEvery === yieldEvery - 1) await yieldToEventLoop();
    if (options.onProgress && (n === 0 || attempts % progressEvery === 0)) {
      options.onProgress({ attempts, counter: n, elapsedMs: now() - start, cost: 1, format: 'flat' });
    }
    if (bytesToHex(sha256Bytes(utf8ToBytes(`${challenge.salt}${n}`))) === target) {
      const timeMs = now() - start;
      const json = JSON.stringify({
        algorithm: challenge.algorithm,
        challenge: challenge.challenge,
        number: n,
        salt: challenge.salt,
        signature: challenge.signature,
      });
      return { payloadB64: bytesToBase64(utf8ToBytes(json)), counter: n, timeMs, attempts };
    }
  }
  throw new AltchaError('solution_not_found', 'No se encontró solución ALTCHA (plano)');
}
