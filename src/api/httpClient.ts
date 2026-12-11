/**
 * Cliente HTTP común (03 §5.6 `httpClient.ts`): resuelve rutas rotadas desde meta y añade
 * UA + cabeceras de navegador, `Authorization`, `x-dp`, `x-cs` y PoP (si `x-dp` es t=4).
 * Reintentos según 01 §2.7:
 *  - 404 vacío en ruta rotada -> invalidar meta y reintentar 1 vez;
 *  - 403 vacío -> re-atestar `x-dp` y reintentar 1 vez;
 *  - 401 con JWT -> limpiar sesión, avisar al handler y lanzar UNAUTHENTICATED;
 *    401 sin JWT (p. ej. catálogo anónimo) -> solo lanzar UNAUTHENTICATED;
 *  - 429 / 502-504 -> backoff solo en GET (no se repiten POST no idempotentes).
 * Con `noAutoRetry` (POST pay) ninguno de estos casos reenvía la petición.
 */

import { getPopSigner, signPopHeaders } from '../security/pop';
import { decodeDevicePassType, secureStorage } from '../security/secureStorage';
import { ensureFreshDevicePass, noteDevicePassPopMode } from './attest';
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
  /** Cuerpo JSON string o `FormData` (multipart; no fijar Content-Type). */
  body?: string | FormData;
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
  /**
   * Petición no idempotente (p. ej. POST pay): nunca se reenvía automáticamente, ni por
   * 404/403 vacío ni tras refresh de JWT ni por red/429/5xx. Meta, `x-dp` y JWT se
   * renuevan igualmente para que el reintento manual del usuario salga con datos frescos.
   */
  noAutoRetry?: boolean;
  /** Se llama justo antes de enviar cada intento (tras attest/PoP), para saber si salió a red. */
  onDispatch?: () => void;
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

/** `auth.ts` importa este módulo: require diferido para romper el ciclo (Metro y Jest). */
function loadAuthModule(): typeof import('./auth') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('./auth') as typeof import('./auth');
}

/** Intenta renovar el JWT (gated por flag + refreshToken guardado). `true` si se renovó. */
export async function tryRefreshSessionJwt(): Promise<boolean> {
  try {
    const { tryRefreshJwt } = loadAuthModule();
    return Boolean(await tryRefreshJwt());
  } catch {
    return false;
  }
}

/**
 * Sesión rechazada por el servidor (HTTP 401 o GraphQL `UNAUTHENTICATED`): consulta
 * ban-status con el JWT aún presente, limpia la sesión y avisa al handler de UI.
 */
export async function handleSessionUnauthorized(): Promise<void> {
  let ban: import('./types').BanStatusResponse | null = null;
  try {
    const { resolveUnauthorizedBan } = loadAuthModule();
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
}

/**
 * PoP solo con `x-dp` t=4. Preferir claim `t` del JWT; si no se puede leer,
 * caer a `installationMeta.isPopT4` (p. ej. meta perdida tras OTA parcial).
 */
async function devicePassNeedsPop(dp: string): Promise<boolean> {
  const t = decodeDevicePassType(dp);
  if (t === 4) {
    noteDevicePassPopMode(true);
    return true;
  }
  if (t === 3) {
    noteDevicePassPopMode(false);
    return false;
  }
  const inst = await secureStorage.getInstallationMeta();
  const needs = Boolean(inst?.isPopT4);
  noteDevicePassPopMode(needs);
  return needs;
}

async function buildPopHeadersIfNeeded(args: {
  method: string;
  pathWithQuery: string;
  contentType: string;
  body: string;
  dp: string;
}): Promise<Record<string, string>> {
  if (!(await devicePassNeedsPop(args.dp))) return {};
  const signer = getPopSigner();
  if (!signer.isAvailable()) {
    throw new NotImplementedError(
      'PoP KM-CERO-POP/1: x-dp es t=4 pero no hay PopSigner nativo (hace falta development build, no Expo Go)',
      '04-implementacion-expo-pantallas-y-nativos.md §5.13',
    );
  }
  return signPopHeaders({ ...args, origin: POP_ORIGIN, signer });
}

function isFormDataBody(body: string | FormData | undefined): body is FormData {
  return typeof FormData !== 'undefined' && body instanceof FormData;
}

export async function apiRequest(opts: ApiRequestOptions): Promise<ApiResponse> {
  const method = opts.method ?? 'GET';
  const noAutoRetry = opts.noAutoRetry === true;
  const maxRetries = noAutoRetry ? 0 : (opts.maxRetries ?? 2);
  const useDevicePass = opts.withDevicePass !== false;
  let slotRetried = false;
  let dpRetried = false;
  let jwtRefreshRetried = false;

  for (let attempt = 0; ; attempt++) {
    const basePath = opts.pathKind ? await getClientPath(opts.pathKind) : opts.path;
    if (!basePath) throw new Error('apiRequest: indica pathKind o path');
    const pathWithQuery = withQuery(basePath, opts.query);

    const multipart = isFormDataBody(opts.body);
    // FormData: dejar que RN/fetch fijen multipart boundary (no Content-Type manual).
    const contentType = multipart
      ? ''
      : (opts.contentType ?? (opts.body !== undefined ? 'application/json' : ''));
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (contentType) headers['Content-Type'] = contentType;
    const popBody = typeof opts.body === 'string' ? opts.body : '';

    if (opts.withAuth) {
      // Si hay refreshToken (PROPUESTA §7.2) y el JWT caduca pronto, renovar antes de enviar.
      try {
        const { ensureFreshJwt } = loadAuthModule();
        await ensureFreshJwt();
      } catch {
        // No bloquear la petición si el refresh propuesto falla.
      }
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
        await buildPopHeadersIfNeeded({
          method,
          pathWithQuery,
          contentType,
          body: popBody,
          dp,
        }),
      );
    }

    let res: Response;
    opts.onDispatch?.();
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
      if (!noAutoRetry) continue;
    }

    // 403 vacío: PoP/UA/IP (doc). 400 vacío: a menudo AppBuild/enrollment o capa previa
    // opaca; un re-attest + 1 reintento alinea el caso “captcha tras dp” con 403.
    if (
      (res.status === 403 || res.status === 400) &&
      useDevicePass &&
      !dpRetried &&
      isEmptyBody(body)
    ) {
      dpRetried = true;
      if (!noAutoRetry) {
        await ensureFreshDevicePass(true);
        continue;
      }
      await ensureFreshDevicePass(true).catch(() => undefined);
    }

    if (res.status === 401 && opts.withAuth && !opts.suppressUnauthorizedHandler) {
      // Solo cerrar sesión si había JWT: catálogo anónimo puede devolver 401
      // (p. ej. PUBLIC_SHOP_ENABLED=off) sin que exista sesión que caducar.
      const hadJwt = Boolean(await secureStorage.getJwt());
      if (hadJwt) {
        // Un intento de refresh (PROPUESTA §7.2) antes de tumbar la sesión.
        if (!jwtRefreshRetried) {
          jwtRefreshRetried = true;
          if (await tryRefreshSessionJwt()) {
            if (!noAutoRetry) continue;
            throw createApiError('UNAUTHENTICATED', 'La sesión se renovó: vuelve a intentarlo.', {
              httpStatus: 401,
              action: 'none',
            });
          }
        }
        await handleSessionUnauthorized();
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
