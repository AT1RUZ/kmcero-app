/**
 * Proof-of-Possession por petición para `x-dp` t=4 (app-key), 02 §4.1 Capa 4 punto 4.
 *
 * Canonical `KM-CERO-POP/1` (9 líneas unidas por `\n`, sin `\n` final):
 *   KM-CERO-POP/1, METHOD, APP_POP_ORIGIN, path+query ordenada (RFC 3986), content-type en
 *   minúsculas (sin parámetros), base64url(SHA256(body)), ts epoch s, nonce [A-Za-z0-9_-]{20,80},
 *   base64url(SHA256(utf8(x-dp))).
 *
 * La construcción es JS; la firma ECDSA P-256 (DER base64url) la hace la clave no exportable
 * del Keystore a través de `PopSigner`. El signer por defecto es un stub; en development build
 * `installNativeSecurityProviders()` (04 §5.13) lo sustituye por el módulo nativo.
 */

import { NotImplementedError } from '../api/stubs';
import { bytesToBase64Url, utf8ToBytes } from './crypto/encoding';
import { randomUrlSafeString } from './crypto/random';
import { sha256Bytes } from './crypto/sha256';

export const POP_CANONICAL_VERSION = 'KM-CERO-POP/1';

export interface PopSigner {
  /** `true` si hay una clave hardware disponible para firmar. */
  isAvailable(): boolean;
  /** Firma ECDSA-SHA256 (DER) de `payload`, codificada en base64url sin padding. */
  signBase64Url(payload: Uint8Array): Promise<string>;
}

export const nativePopSignerStub: PopSigner = {
  isAvailable: () => false,
  signBase64Url: () =>
    Promise.reject(
      new NotImplementedError(
        'firma PoP con clave EC P-256 del Keystore: hace falta development build (no Expo Go); módulo nativo kmcero-keystore',
        '04-implementacion-expo-pantallas-y-nativos.md §5.13',
      ),
    ),
};

let currentSigner: PopSigner = nativePopSignerStub;

/** Inyecta el signer real (módulo nativo) cuando exista. */
export function setPopSigner(signer: PopSigner): void {
  currentSigner = signer;
}

export function getPopSigner(): PopSigner {
  return currentSigner;
}

const rfc3986 = (s: string) =>
  encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Path + query con parámetros ordenados por clave y valor y codificados RFC 3986. */
export function canonicalizePathAndQuery(pathWithQuery: string): string {
  const qIdx = pathWithQuery.indexOf('?');
  const pathname = qIdx === -1 ? pathWithQuery : pathWithQuery.slice(0, qIdx);
  const rawSearch = qIdx === -1 ? '' : pathWithQuery.slice(qIdx + 1);
  if (!rawSearch) return pathname;
  const pairs = Array.from(new URLSearchParams(rawSearch).entries()).sort((a, b) =>
    a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1,
  );
  const qs = pairs.map(([k, v]) => `${rfc3986(k)}=${rfc3986(v)}`).join('&');
  return qs ? `${pathname}?${qs}` : pathname;
}

export function sha256B64Url(bytes: Uint8Array): string {
  return bytesToBase64Url(sha256Bytes(bytes));
}

export interface PopCanonicalInput {
  method: string;
  origin: string;
  pathWithQuery: string;
  contentType: string;
  bodySha256: string;
  ts: string;
  nonce: string;
  dp: string;
}

export function buildPopCanonical(input: PopCanonicalInput): string {
  return [
    POP_CANONICAL_VERSION,
    input.method.toUpperCase(),
    input.origin.replace(/\/+$/, ''),
    canonicalizePathAndQuery(input.pathWithQuery),
    input.contentType.toLowerCase().split(';')[0]!.trim(),
    input.bodySha256,
    input.ts,
    input.nonce,
    sha256B64Url(utf8ToBytes(input.dp)),
  ].join('\n');
}

export interface PopHeadersInput {
  method: string;
  origin: string;
  pathWithQuery: string;
  contentType: string;
  body: Uint8Array | string;
  dp: string;
  signer?: PopSigner;
  /** Solo tests. */
  nowMs?: number;
  /** Solo tests. */
  nonce?: string;
}

/** Calcula `x-dp-ts`, `x-dp-nonce`, `x-dp-content-sha256` y firma `x-dp-proof`. */
export async function signPopHeaders(input: PopHeadersInput): Promise<Record<string, string>> {
  const signer = input.signer ?? currentSigner;
  const bodyBytes = typeof input.body === 'string' ? utf8ToBytes(input.body) : input.body;
  const ts = String(Math.floor((input.nowMs ?? Date.now()) / 1000));
  const nonce = input.nonce ?? randomUrlSafeString(18);
  const bodySha256 = sha256B64Url(bodyBytes);
  const canonical = buildPopCanonical({
    method: input.method,
    origin: input.origin,
    pathWithQuery: input.pathWithQuery,
    contentType: input.contentType,
    bodySha256,
    ts,
    nonce,
    dp: input.dp,
  });
  const proof = await signer.signBase64Url(utf8ToBytes(canonical));
  return {
    'x-dp-ts': ts,
    'x-dp-nonce': nonce,
    'x-dp-content-sha256': bodySha256,
    'x-dp-proof': proof,
  };
}
