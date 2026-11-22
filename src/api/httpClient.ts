/**
 * Cliente HTTP común (03 §5.6 `httpClient.ts`): resuelve rutas rotadas desde meta y añade
 * UA + cabeceras de navegador, `Authorization`, `x-dp`, `x-cs` y PoP (si `x-dp` es t=4).
 * Reintentos según 01 §2.7:
 *  - 404 vacío en ruta rotada -> invalidar meta y reintentar 1 vez;
 *  - 403 vacío -> re-atestar `x-dp` y reintentar 1 vez;
 *  - 401 -> limpiar sesión, avisar al handler y lanzar UNAUTHENTICATED;
 *  - 429 / 502-504 -> backoff solo en GET (no se repiten POST no idempotentes).
 */

import { getPopSigner, signPopHeaders } from '../security/pop';
import { secureStorage } from '../security/secureStorage';
import { ensureFreshDevicePass } from './attest';
import { POP_ORIGIN } from './config';
import type { ClientPathKind, QueryParams } from './endpoints';
import { apiErrorFromHttp, createApiError, parseRetryAfter } from './errors';
import { NotImplementedError } from './stubs';
import { getClientPath, invalidateMeta } from './metaStore';
import { DEFAULT_TIMEOUT_MS, isEmptyBody, rawFetch, readBody, sleep, withQuery } from './transport';

export type ApiMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ApiRequestOptions {
  method?: ApiMethod;
  /** Tipo lógico de ruta rotativa (`paths[po[i]]`). Excluyente con `path`. */
  pathKind?: ClientPathKind;
  /** Ruta fija (p. ej. `/api/auth/session`). */
  path?: string;
  query?: QueryParams;
  /** Cuerpo ya serializado (JSON). */
  body?: string;
  contentType?: string;
  headers?: Record<string, string>;
  withAuth?: boolean;
  /** Por defecto `true`. */
  withDevicePass?: boolean;
  withHumanPass?: boolean;
  timeoutMs?: number;
  /** Reintentos por red/429/5xx en GET. Por defecto 2. */
  maxRetries?: number;
  /** Si true, un 401 no limpia sesión ni llama al unauthorized handler (p. ej. ban-status probe). */
  suppressUnauthorizedHandler?: boolean;
}

export interface ApiResponse {
  status: number;
  ok: boolean;
  headers: Headers;
  /** `undefined` si vacío, JSON si parsea, texto en otro caso. */
  body: unknown;
}

export type UnauthorizedPayload = {
  /** Resultado de `GET /api/auth/ban-status` consultado antes de borrar el JWT. */
  ban: import('./types').BanStatusResponse | null;
};

export type UnauthorizedHandler = (payload: UnauthorizedPayload) => void | Promise<void>;

let onUnauthorized: UnauthorizedHandler | null = null;

/**
 * Registra el callback de sesión expirada (p. ej. navegar a banned/unauthorized).
 * En un 401 autenticado se consulta ban-status **antes** de limpiar JWT/x-cs.
 */
export function setUnauthorizedHandler(cb: UnauthorizedHandler | null): void {
  onUnauthorized = cb;
}

async function buildPopHeadersIfNeeded(args: {
  method: string;
  pathWithQuery: string;
  contentType: string;
  body: string;
  dp: string;
}): Promise<Record<string, string>> {
  const inst = await secureStorage.getInstallationMeta();
  if (!inst?.isPopT4) return {};
  const signer = getPopSigner();
  if (!signer.isAvailable()) {
    throw new NotImplementedError(
      'PoP KM-CERO-POP/1: x-dp es t=4 pero no hay PopSigner nativo (hace falta development build, no Expo Go)',
      '04-implementacion-expo-pantallas-y-nativos.md §5.13',
    );
  }
  return signPopHeaders({ ...args, origin: POP_ORIGIN, signer });
}

export async function apiRequest(opts: ApiRequestOptions): Promise<ApiResponse> {
  const method = opts.method ?? 'GET';
  const maxRetries = opts.maxRetries ?? 2;
  const useDevicePass = opts.withDevicePass !== false;
  let slotRetried = false;
  let dpRetried = false;

  for (let attempt = 0; ; attempt++) {
    const basePath = opts.pathKind ? await getClientPath(opts.pathKind) : opts.path;
    if (!basePath) throw new Error('apiRequest: indica pathKind o path');
    const pathWithQuery = withQuery(basePath, opts.query);

    const contentType = opts.contentType ?? (opts.body !== undefined ? 'application/json' : '');
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (contentType) headers['Content-Type'] = contentType;

    if (opts.withAuth) {
      const jwt = await secureStorage.getJwt();
      if (jwt) headers.Authorization = `Bearer ${jwt}`;
    }
    if (opts.withHumanPass) {
      const cs = await secureStorage.getHumanPass();
      if (cs) headers['x-cs'] = cs;
    }
    if (useDevicePass) {
      const dp = await ensureFreshDevicePass(false);
      headers['x-dp'] = dp;
      Object.assign(
        headers,
        await buildPopHeadersIfNeeded({ method, pathWithQuery, contentType, body: opts.body ?? '', dp }),
      );
    }

    let res: Response;
    try {
      res = await rawFetch(pathWithQuery, {
        method,
        headers,
        body: opts.body,
        timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      });
    } catch (err) {
      if (method === 'GET' && attempt < maxRetries) {
        await sleep(400 * 2 ** attempt + Math.floor(Math.random() * 200));
        continue;
      }
      throw err;
    }

    const body = await readBody(res);
    const retryAfter = res.headers.get('retry-after');

    if (res.status === 404 && opts.pathKind && !slotRetried && isEmptyBody(body)) {
      slotRetried = true;
      invalidateMeta();
      continue;
    }

    if (res.status === 403 && useDevicePass && !dpRetried && isEmptyBody(body)) {
      dpRetried = true;
      await ensureFreshDevicePass(true);
      continue;
    }

    if (res.status === 401 && opts.withAuth && !opts.suppressUnauthorizedHandler) {
      // ban-status con el JWT aún presente (bearerOptional); luego limpia sesión.
      let ban: import('./types').BanStatusResponse | null = null;
      try {
        const { resolveUnauthorizedBan } = await import('./auth');
        ban = await resolveUnauthorizedBan();
      } catch {
        ban = null;
      }
      await secureStorage.clearAuthSession();
      try {
        await onUnauthorized?.({ ban });
      } catch {
        // El handler de UI no debe tumbar el flujo del error 401.
      }
      throw apiErrorFromHttp({ status: 401, body, retryAfter });
    }

    if (res.status === 429) {
      const retrySec = parseRetryAfter(retryAfter) ?? 5;
      if (method === 'GET' && attempt < maxRetries && retrySec <= 15) {
        await sleep(retrySec * 1000);
        continue;
      }
      throw apiErrorFromHttp({ status: 429, body, retryAfter });
    }

    if ((res.status === 502 || res.status === 503 || res.status === 504) && method === 'GET' && attempt < maxRetries) {
      await sleep(600 * 2 ** attempt);
      continue;
    }

    return { status: res.status, ok: res.ok, headers: res.headers, body };
  }
}

/** Como `apiRequest`, pero lanza `ApiError` (errors.ts) si la respuesta no es 2xx. */
export async function apiRequestJson<T>(opts: ApiRequestOptions): Promise<T> {
  const res = await apiRequest(opts);
  if (!res.ok) {
    throw apiErrorFromHttp({ status: res.status, body: res.body, retryAfter: res.headers.get('retry-after') });
  }
  if (res.body === undefined) {
    throw createApiError('UNKNOWN', 'Respuesta vacía del servidor', { httpStatus: res.status });
  }
  return res.body as T;
}
