/**
 * Permiso de notificaciones para Configuración (mostrar estado + activar / abrir ajustes).
 */

import { Linking, Platform } from 'react-native';
import { registerLocalPushToken } from './pushRegistration';

export type NotifPermissionStatus =
  | 'granted'
  | 'denied'
  | 'undetermined'
  | 'unavailable';

export type NotifPermissionSnapshot = {
  status: NotifPermissionStatus;
  canAskAgain: boolean;
};

export type NotifPermissionStatusLabelKey =
  | 'notif_permission_status_granted'
  | 'notif_permission_status_denied'
  | 'notif_permission_status_undetermined'
  | 'notif_permission_status_unavailable';

type ExpoNotifications = typeof import('expo-notifications');

function getNotifications(): ExpoNotifications | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as ExpoNotifications;
  } catch {
    return null;
  }
}

/** Si el SO ya no muestra el diálogo, hay que mandar al usuario a Ajustes del sistema. */
export function shouldOpenSystemSettings(snap: NotifPermissionSnapshot): boolean {
  return snap.status === 'denied' && !snap.canAskAgain;
}

export function notifPermissionStatusLabelKey(
  status: NotifPermissionStatus,
): NotifPermissionStatusLabelKey {
  switch (status) {
    case 'granted':
      return 'notif_permission_status_granted';
    case 'denied':
      return 'notif_permission_status_denied';
    case 'undetermined':
      return 'notif_permission_status_undetermined';
    case 'unavailable':
    default:
      return 'notif_permission_status_unavailable';
  }
}

function mapStatus(
  status: string | undefined,
  granted: boolean | undefined,
): NotifPermissionStatus {
  if (granted === true || status === 'granted') return 'granted';
  if (status === 'denied') return 'denied';
  if (status === 'undetermined') return 'undetermined';
  return 'unavailable';
}

export async function getNotificationPermissionSnapshot(): Promise<NotifPermissionSnapshot> {
  if (Platform.OS === 'web') {
    return { status: 'unavailable', canAskAgain: false };
  }

  const Notifications = getNotifications();
  if (!Notifications) {
    return { status: 'unavailable', canAskAgain: false };
  }

  try {
    const current = await Notifications.getPermissionsAsync();
    const status = mapStatus(current.status, current.granted);
    const canAskAgain = current.canAskAgain !== false;
    return { status, canAskAgain };
  } catch {
    return { status: 'unavailable', canAskAgain: false };
  }
}

/**
 * Si se puede pedir, solicita permiso (y prepara canal/token local).
 * Si el SO lo bloqueó, abre Ajustes del sistema.
 */
export async function enableNotificationPermission(): Promise<NotifPermissionSnapshot> {
  const current = await getNotificationPermissionSnapshot();
  if (current.status === 'granted') return current;

  if (shouldOpenSystemSettings(current)) {
    try {
      await Linking.openSettings();
    } catch {
      // Sin Alert: el usuario puede reintentar o ir a ajustes manualmente.
    }
    return getNotificationPermissionSnapshot();
  }

  await registerLocalPushToken();
  return getNotificationPermissionSnapshot();
}
