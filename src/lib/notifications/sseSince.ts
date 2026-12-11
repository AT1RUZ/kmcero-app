/**
 * Helpers puros de cursor `since` para el stream SSE (C3) — testeables sin XHR/SecureStore.
 */

import type { SsePushEvent } from './sseClient.types';

/** Cursor temporal en SecureStore (guía 10-push-gateway). */
export const LAST_SINCE_KEY = 'kmcero.notif.last_since';

/** Arma la URL del stream con `?since=` si hay cursor válido (epoch ms). */
export function buildNotificationsStreamUrl(
  baseUrl: string,
  sinceMs?: string | null,
): string {
  const root = baseUrl.replace(/\/$/, '');
  const path = `${root}/api/notifications/stream`;
  if (sinceMs && /^\d+$/.test(sinceMs)) {
    return `${path}?since=${encodeURIComponent(sinceMs)}`;
  }
  return path;
}

/**
 * Cursor a persistir tras un evento: `timestamp` del payload > `createdAt` > ahora.
 * Alinea redelivery del gateway (`minScore = sinceMs + 1`).
 */
export function resolveSinceCursorMs(evt: SsePushEvent, fallbackMs = Date.now()): number {
  if (typeof evt.timestamp === 'number' && Number.isFinite(evt.timestamp)) {
    return Math.floor(evt.timestamp);
  }
  if (typeof evt.createdAt === 'number' && Number.isFinite(evt.createdAt)) {
    return Math.floor(evt.createdAt);
  }
  if (typeof evt.createdAt === 'string' && evt.createdAt) {
    const parsed = Date.parse(evt.createdAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackMs;
}
