/**
 * Canales Android para notificaciones locales (SSE) y futuras remotas.
 * `kmcero-alerts` = HIGH (heads-up); `default` = fallback del plugin expo-notifications.
 */

export const DEFAULT_CHANNEL_ID = 'default';
export const ALERTS_CHANNEL_ID = 'kmcero-alerts';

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
