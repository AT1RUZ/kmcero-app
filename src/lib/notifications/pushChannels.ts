/**
 * Canales Android para notificaciones locales (SSE) y futuras remotas.
 * `kmcero-alerts` = HIGH (heads-up); `default` = fallback del plugin expo-notifications.
 */

export const DEFAULT_CHANNEL_ID = 'default';
export const ALERTS_CHANNEL_ID = 'kmcero-alerts';
/** Grupo Android/iOS compartido con el backend: el resumen agrupado hereda el icono monocromo. */
export const NOTIFICATION_THREAD_IDENTIFIER = 'kmcero';

function normalizedNotificationType(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/**
 * Identificador estable de una notificación local/remota.
 * - `tag` explícito del backend (p. ej. `stock-<productId>`) tiene prioridad.
 * - Avisos de stock sin tag usan el respaldo `stock-<productId>`, reconociendo
 *   tanto `type` como el nombre del evento SSE y variantes de mayúsculas/separadores.
 * - Un `productId` vacío o no textual no genera identificador.
 */
export function resolveNotificationIdentifier(input: {
  tag?: unknown;
  productId?: unknown;
  type?: unknown;
  eventName?: unknown;
}): string | undefined {
  const tag = typeof input.tag === 'string' ? input.tag.trim() : '';
  if (tag) return tag;
  const isStockAvailable =
    normalizedNotificationType(input.type) === 'STOCK_AVAILABLE' ||
    normalizedNotificationType(input.eventName) === 'STOCK_AVAILABLE';
  const productId = typeof input.productId === 'string' ? input.productId.trim() : '';
  if (isStockAvailable && productId) return `stock-${productId}`;
  return undefined;
}

type ExpoNotifications = typeof import('expo-notifications');

/** Crea/actualiza canales. Fail-soft si el módulo nativo no está. */
export async function ensureAndroidNotificationChannels(
  Notifications: ExpoNotifications,
): Promise<void> {
  await Notifications.setNotificationChannelAsync(DEFAULT_CHANNEL_ID, {
    name: 'KM CERO',
    importance: Notifications.AndroidImportance.DEFAULT,
  }).catch(() => undefined);

  await Notifications.setNotificationChannelAsync(ALERTS_CHANNEL_ID, {
    name: 'Alertas KM CERO',
    description: 'Pagos, pedidos y avisos importantes',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 150, 250],
    enableVibrate: true,
  }).catch(() => undefined);
}
