/**
 * Deduplicación entre la notificación local del SSE y el push remoto de Expo.
 *
 * El mismo evento llega por dos caminos cuando la app está en foreground:
 *   1. SSE (gateway) -> notificación local programada.
 *   2. Expo Push (FCM) -> notificación del sistema mostrada por el handler.
 * Sin deduplicar, el usuario ve dos banners idénticos.
 *
 * La clave es el `id` de la notificación (lo comparten ambos caminos); si no hay
 * `id`, se usa título+cuerpo como aproximación.
 */

export const PUSH_DEDUPE_WINDOW_MS = 8_000;
const MAX_ENTRIES = 50;

const shown = new Map<string, number>();

function nonEmpty(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export function pushNotificationKey(input: {
  id?: unknown;
  notificationId?: unknown;
  title?: unknown;
  body?: unknown;
  message?: unknown;
}): string | null {
  const id = nonEmpty(input.id) ?? nonEmpty(input.notificationId);
  if (id) return `id:${id}`;
  const title = nonEmpty(input.title);
  const body = nonEmpty(input.body) ?? nonEmpty(input.message);
  if (!title && !body) return null;
  return `txt:${title ?? ''}|${body ?? ''}`;
}

function prune(now: number): void {
  for (const [key, at] of shown) {
    if (now - at > PUSH_DEDUPE_WINDOW_MS) shown.delete(key);
  }
  while (shown.size > MAX_ENTRIES) {
    const oldest = shown.keys().next().value;
    if (oldest === undefined) break;
    shown.delete(oldest);
  }
}

export function markPushShown(key: string | null, now: number = Date.now()): void {
  if (!key) return;
  shown.set(key, now);
  prune(now);
}

export function wasPushShownRecently(key: string | null, now: number = Date.now()): boolean {
  if (!key) return false;
  const at = shown.get(key);
  if (at === undefined) return false;
  if (now - at > PUSH_DEDUPE_WINDOW_MS) {
    shown.delete(key);
    return false;
  }
  return true;
}

export function resetPushDedupe(): void {
  shown.clear();
}
