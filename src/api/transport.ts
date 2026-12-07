/**
 * Primitivas de red compartidas por meta, attest y el cliente HTTP (sin dependencias
 * entre ellos para evitar ciclos).
 */

import { API_BASE_URL, buildHeaders } from './config';
import type { QueryParams } from './endpoints';
import { createApiError } from './errors';

export const DEFAULT_TIMEOUT_MS = 15_000;

/** Añade query string a una ruta (los valores null/undefined se omiten). */
export function withQuery(path: string, query?: QueryParams): string {
  if (!query) return path;
  const qs = Object.entries(query)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${path}${path.includes('?') ? '&' : '?'}${qs}` : path;
}

export interface RawFetchInit {
  method: string;
  headers?: Record<string, string>;
  /** JSON string o FormData (multipart). */
  body?: string | FormData;
  timeoutMs?: number;
}

/**
 * `fetch` a `API_BASE_URL + pathWithQuery` con UA y cabeceras de navegador fijos y timeout.
 * Lanza `ApiError` NETWORK_ERROR ante fallo de red o timeout.
 */
export async function rawFetch(pathWithQuery: string, init: RawFetchInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  try {
    return await fetch(`${API_BASE_URL}${pathWithQuery}`, {
      method: init.method,
      headers: { ...buildHeaders(), ...(init.headers ?? {}) },
      body: init.body,
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    throw createApiError(
      'NETWORK_ERROR',
      aborted ? 'Tiempo de espera agotado al conectar con KM CERO.' : 'Error de red al conectar con el servidor.',
      { cause: err },
    );
  } finally {
    clearTimeout(timer);
  }
}

/** Lee el cuerpo: `undefined` si está vacío, JSON si parsea, texto en otro caso. */
export async function readBody(res: Response): Promise<unknown> {
  const text = await res.text().catch(() => '');
  if (!text.trim()) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export function isEmptyBody(body: unknown): boolean {
  return (
    body === undefined ||
    body === null ||
    body === '' ||
    (typeof body === 'object' && !Array.isArray(body) && Object.keys(body as object).length === 0)
  );
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
