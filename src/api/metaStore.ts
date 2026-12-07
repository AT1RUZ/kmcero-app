/**
 * Bootstrap de `GET /api/client/meta` (01 §2.2, 03 §5.5): descifra `{ p }` con la clave de
 * transporte, valida, cachea en memoria hasta `exp` y resuelve rutas (`paths[po[i]]`),
 * mutaciones opacas (`ops[]`) y claves JSON de attest (`keys[]`).
 * Ante un 404 vacío de un slot rotado, `httpClient` llama a `invalidateMeta()` y reintenta 1 vez (2.7).
 */

import { getTransportBootstrapKey, hasTransportBootstrapKeyFromEnv } from '../security/crypto/transportKey';
import { OpaqueCryptoError, unwrapW0 } from '../security/crypto/w0Core';
import { SecurityConfigError } from '../security/securityConfig';
import { diag, diagErrorFields } from '../telemetry/logger';
import {
  ATTEST_KEY_KINDS,
  CLIENT_PATH_KINDS,
  GRAPHQL_CANONICAL_PATH,
  REST_ENDPOINTS,
  resolveClientPath,
  type AttestKeyKind,
  type ClientPathKind,
} from './endpoints';
import { apiErrorFromHttp, createApiError } from './errors';
import { OPAQUE_CANONICAL_NAMES, OPAQUE_OPERATION_INDEX, type OpaqueOperationKind } from './graphql';
import { API_BASE_URL } from './config';
import { rawFetch, readBody } from './transport';
import type { ClientMeta } from './types';

/** Margen antes de `exp` a partir del cual se vuelve a pedir meta. */
export const META_SKEW_MS = 30_000;
/** Vigencia por defecto si meta no trae `exp`. */
export const META_DEFAULT_TTL_MS = 30 * 60 * 1000;
/** Vigencia mínima si `exp` ya pasó según el reloj del dispositivo (reloj desajustado). */
export const META_MIN_TTL_MS = 60_000;

export class MetaError extends Error {
  readonly code: 'decrypt_failed' | 'invalid_json' | 'invalid_shape' | 'invalid_permutation';

  constructor(code: MetaError['code'], message: string, options?: { cause?: unknown }) {
    super(message);
    this.name = 'MetaError';
    this.code = code;
    if (options?.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
    Object.setPrototypeOf(this, MetaError.prototype);
  }
}

/** Prefijo del sobre `p` sin volcar el payload. */
function metaPayloadPrefixKind(p: string): 'w0.' | 'w2.' | 'w1.' | 'other' {
  const raw = p.trim();
  if (raw.startsWith('w0.')) return 'w0.';
  if (raw.startsWith('w2.')) return 'w2.';
  if (raw.startsWith('w1.')) return 'w1.';
  return 'other';
}

/** Motivo corto de fallo de decrypt (sin secretos). */
function metaDecryptFailReason(err: unknown): string {
  if (err instanceof SecurityConfigError) return 'missing_key';
  if (err instanceof OpaqueCryptoError) return err.code;
  if (err instanceof MetaError) {
    const cause = (err as { cause?: unknown }).cause;
    if (cause instanceof SecurityConfigError) return 'missing_key';
    if (cause instanceof OpaqueCryptoError) return cause.code;
    if (err.code === 'decrypt_failed') return 'decrypt_failed';
    return err.code;
  }
  return 'decrypt_failed';
}

const CANONICAL_ATTEST_KEYS: Record<AttestKeyKind, string> = {
  signals: 's',
  app: 'a',
  webProof: 'w',
  nonce: 'nonce',
  dp: 'dp',
  deviceHint: 'deviceHint',
  type: 'type',
  payload: 'payload',
  mac: 'mac',
  packageId: 'packageId',
  certSha256: 'certSha256',
  bucket: 'b',
};

export function canonicalClientPath(kind: ClientPathKind): string {
  return kind === 'graphql' ? GRAPHQL_CANONICAL_PATH : REST_ENDPOINTS[kind].path;
}

function stringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x : '')) : [];
}

/** Rotación activa: el servidor manda `wk` (03 §5.5). */
export function isRotationActive(meta: ClientMeta): boolean {
  return Boolean(meta.wk);
}

/**
 * Descifra y valida el `p` de meta. Lanza `MetaError` si el sobre, el JSON, `exp`
 * o la permutación `po[]` son inválidos.
 */
export function decodeMetaPayload(p: string, transportKey?: string): ClientMeta {
  let key: string;
  try {
    key = transportKey ?? getTransportBootstrapKey();
  } catch (err) {
    if (err instanceof SecurityConfigError) {
      throw new MetaError(
        'decrypt_failed',
        `No se pudo descifrar meta: falta ${err.variable}. Pon EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY en .env.`,
        { cause: err },
      );
    }
    throw err;
  }

  let plain: string;
  try {
    plain = unwrapW0(p, key);
  } catch (err) {
    throw new MetaError(
      'decrypt_failed',
      'No se pudo descifrar meta. Comprueba EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY (clave pública rotada del backend).',
      { cause: err },
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(plain);
  } catch (err) {
    throw new MetaError('invalid_json', 'meta descifrado no es JSON válido', { cause: err });
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new MetaError('invalid_shape', 'meta debe ser un objeto');
  }
  const raw = parsed as Record<string, unknown>;

  if (raw.exp !== undefined && (typeof raw.exp !== 'number' || !Number.isFinite(raw.exp) || raw.exp <= 0)) {
    throw new MetaError('invalid_shape', 'meta.exp inválido');
  }

  const meta: ClientMeta = {
    v: typeof raw.v === 'string' ? raw.v : String(raw.v ?? ''),
    exp: typeof raw.exp === 'number' ? raw.exp : 0,
    ops: stringArray(raw.ops),
    paths: stringArray(raw.paths),
    po: Array.isArray(raw.po) ? raw.po.map((n) => Number(n)) : [],
    keys: stringArray(raw.keys),
    sk: stringArray(raw.sk),
    wk: typeof raw.wk === 'string' ? raw.wk : '',
    wv: typeof raw.wv === 'string' ? raw.wv : '',
  };

  if (isRotationActive(meta)) {
    if (meta.po.length !== CLIENT_PATH_KINDS.length || meta.paths.length !== CLIENT_PATH_KINDS.length) {
      throw new MetaError('invalid_permutation', 'meta.po/paths no tienen la longitud esperada');
    }
    for (const kind of CLIENT_PATH_KINDS) {
      if (kind === 'meta') continue;
      try {
        resolveClientPath(meta, kind);
      } catch (err) {
        throw new MetaError('invalid_permutation', `meta sin slot para ${kind}`, { cause: err });
      }
    }
  }
  return meta;
}

/** Ruta real del tipo lógico: rotada si hay rotación; canónica si no. `meta` siempre canónica. */
export function resolveMetaPath(meta: ClientMeta, kind: ClientPathKind): string {
  if (kind === 'meta' || !isRotationActive(meta)) return canonicalClientPath(kind);
  return resolveClientPath(meta, kind);
}

/** Nombre real de la mutación opaca (`ops[i]`), o el canónico si meta no lo trae. */
export function resolveMetaOpName(meta: ClientMeta, kind: OpaqueOperationKind): string {
  const name = meta.ops[OPAQUE_OPERATION_INDEX[kind]];
  return name ? name : OPAQUE_CANONICAL_NAMES[kind];
}

/** Nombre real de una clave JSON de attest (`keys[i]`), o la canónica si meta no la trae. */
export function resolveMetaKey(meta: ClientMeta, kind: AttestKeyKind): string {
  const key = meta.keys[ATTEST_KEY_KINDS.indexOf(kind)];
  return key ? key : CANONICAL_ATTEST_KEYS[kind];
}

/** Meta canónica (sin rotación), usada solo como último recurso en desarrollo (03 §5.5). */
export function buildCanonicalMeta(now = Date.now()): ClientMeta {
  return { v: '', exp: now + META_DEFAULT_TTL_MS, ops: [], paths: [], po: [], keys: [], sk: [], wk: '', wv: '' };
}

/* ------------------------------------------------------------------ */
/* Caché en memoria                                                   */
/* ------------------------------------------------------------------ */

let cached: { meta: ClientMeta; validUntil: number } | null = null;
let inflight: Promise<ClientMeta> | null = null;

function computeValidUntil(meta: ClientMeta, now: number): number {
  if (!meta.exp) return now + META_DEFAULT_TTL_MS;
  return meta.exp > now + META_MIN_TTL_MS ? meta.exp : now + META_MIN_TTL_MS;
}

/** Descarga y descifra meta (sin caché). */
export async function fetchClientMeta(): Promise<ClientMeta> {
  const metaPath = REST_ENDPOINTS.meta.path;
  const metaUrl = `${API_BASE_URL}${metaPath}`;
  diag('meta', 'fetch start', {
    url: metaUrl,
    hasTransportKeyEnv: hasTransportBootstrapKeyFromEnv(),
  });
  const res = await rawFetch(metaPath, {
    method: 'GET',
    headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
  });
  const body = await readBody(res);
  if (!res.ok) {
    const httpErr = apiErrorFromHttp({ status: res.status, body, retryAfter: res.headers.get('retry-after') });
    diag('meta', 'fetch FAIL', { url: metaUrl, status: res.status, ...diagErrorFields(httpErr) });
    throw httpErr;
  }
  const p = typeof body === 'object' && body !== null ? (body as { p?: unknown }).p : undefined;
  if (typeof p !== 'string' || !p) {
    diag('meta', 'fetch FAIL', { url: metaUrl, status: res.status, reason: 'empty_payload' });
    throw createApiError('UNKNOWN', 'Respuesta de meta vacía o inválida', { httpStatus: res.status });
  }
  const prefix = metaPayloadPrefixKind(p);
  diag('meta', 'fetch OK, decrypt start', {
    url: metaUrl,
    status: res.status,
    payloadPrefix: prefix,
    pLength: p.length,
  });
  let meta: ClientMeta;
  try {
    meta = decodeMetaPayload(p);
  } catch (err) {
    const reason = metaDecryptFailReason(err);
    diag('meta', 'decrypt FAIL', {
      url: metaUrl,
      status: res.status,
      payloadPrefix: prefix,
      reason,
      ...diagErrorFields(err),
    });
    if (err instanceof MetaError) {
      // No enmascarar: con OPAQUE_ALIAS_ROTATE=on el fallback canónico provoca 404 en captcha/slots.
      const hint =
        err.code === 'decrypt_failed'
          ? ' Revisa EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY en .env y reinicia Metro.'
          : '';
      throw createApiError('UNKNOWN', `No se pudo leer meta (${err.code}).${hint}`, {
        httpStatus: res.status,
        cause: err,
        userFacing: true,
      });
    }
    throw err;
  }
  diag('meta', 'decrypt OK', {
    url: metaUrl,
    status: res.status,
    payloadPrefix: prefix,
    rotation: isRotationActive(meta),
    paths: meta.paths.length,
    ops: meta.ops.length,
  });
  cached = { meta, validUntil: computeValidUntil(meta, Date.now()) };
  return meta;
}

/** Devuelve meta vigente (caché) o la descarga, deduplicando peticiones concurrentes. */
export async function ensureFreshMeta(): Promise<ClientMeta> {
  if (cached && Date.now() < cached.validUntil - META_SKEW_MS) return cached.meta;
  if (!inflight) {
    inflight = fetchClientMeta().finally(() => {
      inflight = null;
    });
  }
  try {
    return await inflight;
  } catch (err) {
    // Solo reutilizar caché previa válida; NUNCA inventar meta canónica en __DEV__.
    // Contra producción con rotación, el canónico deja captcha/attest en 404 vacío.
    if (cached) return cached.meta;
    throw err;
  }
}

/** Olvida la meta cacheada (404 vacío de slot, CLIENT_OUT_OF_SYNC). */
export function invalidateMeta(): void {
  cached = null;
}

export function getCachedMeta(): ClientMeta | null {
  return cached?.meta ?? null;
}

export async function getClientPath(kind: ClientPathKind): Promise<string> {
  return resolveMetaPath(await ensureFreshMeta(), kind);
}

export async function getOpaqueOpName(kind: OpaqueOperationKind): Promise<string> {
  return resolveMetaOpName(await ensureFreshMeta(), kind);
}

export async function getAttestKey(kind: AttestKeyKind): Promise<string> {
  return resolveMetaKey(await ensureFreshMeta(), kind);
}
