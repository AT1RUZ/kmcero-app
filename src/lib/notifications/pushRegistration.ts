/**
 * Registro local de token Expo Push (04 §5.11 + 05 §7.5 PROPUESTA).
 *
 * Backend actual: solo SSE (`/api/notifications/stream` + ack).
 * Con `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` intenta
 * `POST /api/notifications/push-token` (falla en silencio si el endpoint no existe).
 */

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { REST_ENDPOINTS } from '../../api/endpoints';
import { apiRequest } from '../../api/httpClient';
import { logError } from '../../telemetry/logger';

const EXPO_PUSH_TOKEN_KEY = 'kmcero.notif.expo_push_token';

export type PushRegistrationResult = {
  /** Token Expo Push (`ExponentPushToken[...]`) si se obtuvo. */
  token: string | null;
  /** Permiso concedido. */
  granted: boolean;
  /**
   * `true` si el flag está activo. El POST solo se intenta entonces;
   * hoy el backend es PROPUESTA → 404 no rompe la app.
   */
  backendRegisterEnabled: boolean;
  /** `true` si el POST al backend respondió 2xx. */
  backendRegistered: boolean;
};

type ExpoNotifications = typeof import('expo-notifications');

function getNotifications(): ExpoNotifications | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as ExpoNotifications;
  } catch {
    return null;
  }
}

function projectId(): string | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants') as typeof import('expo-constants');
    const extra = Constants.default?.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
    return (
      extra?.eas?.projectId ||
      Constants.default?.easConfig?.projectId ||
      process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
      undefined
    );
  } catch {
    return process.env.EXPO_PUBLIC_EAS_PROJECT_ID || undefined;
  }
}

function pushRegisterEnabled(): boolean {
  return (process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER ?? '').trim().toLowerCase() === 'true';
}

<<<<<<< HEAD
=======
function emitStatus(): void {
  const copy = { ...snapshot };
  for (const fn of statusListeners) fn(copy);
}

async function persistStatus(next: PushRegistrationSnapshot): Promise<void> {
  snapshot = next;
  emitStatus();
  try {
    const { pending: _pending, ...durable } = next;
    await SecureStore.setItemAsync(PUSH_STATUS_KEY, JSON.stringify(durable));
  } catch {
    // Fail-soft: la card sigue con memoria.
  }
}

function parseStoredStatus(raw: string | null): Partial<PushRegistrationSnapshot> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PushRegistrationSnapshot>;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/** Hidrata SecureStore → memoria (una vez). Seguro llamar varias veces. */
export async function hydratePushRegistrationStatus(): Promise<PushRegistrationSnapshot> {
  if (statusHydrated) return getPushRegistrationSnapshot();
  statusHydrated = true;
  try {
    const raw = await SecureStore.getItemAsync(PUSH_STATUS_KEY);
    const stored = parseStoredStatus(raw);
    if (stored) {
      snapshot = {
        granted: Boolean(stored.granted),
        backendRegisterEnabled: pushRegisterEnabled(),
        backendRegistered: Boolean(stored.backendRegistered),
        hasExpoToken: Boolean(stored.hasExpoToken),
        hasDeviceToken: Boolean(stored.hasDeviceToken),
        pending: false,
        error: Boolean(stored.error),
        updatedAt: typeof stored.updatedAt === 'number' ? stored.updatedAt : null,
      };
      emitStatus();
    } else {
      snapshot = { ...snapshot, backendRegisterEnabled: pushRegisterEnabled() };
    }
  } catch {
    snapshot = { ...snapshot, backendRegisterEnabled: pushRegisterEnabled() };
  }
  return getPushRegistrationSnapshot();
}

export function getPushRegistrationSnapshot(): PushRegistrationSnapshot {
  return { ...snapshot };
}

export function subscribePushRegistrationStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  listener(getPushRegistrationSnapshot());
  return () => {
    statusListeners.delete(listener);
  };
}

/**
 * Mapea el snapshot a un estado de UI para la card de Configuración.
 * Puro: útil en tests sin SecureStore / Notifications.
 */
export function resolvePushRegistrationUiState(
  s: PushRegistrationSnapshot,
): PushRegistrationUiState {
  if (s.pending) return 'pending';
  if (s.error && !s.backendRegistered) return 'error';
  if (!s.backendRegisterEnabled) return 'flag_off';
  if (!s.granted) return 'permission_denied';
  if (s.backendRegistered) return 'registered';
  if (s.hasExpoToken || s.hasDeviceToken) return 'local_only';
  return 'idle';
}

async function readInstallationId(): Promise<string | undefined> {
  try {
    const meta = await secureStorage.getInstallationMeta();
    const id = meta?.installationId?.trim();
    return id || undefined;
  } catch {
    return undefined;
  }
}

>>>>>>> 83ca5f4 (wip: cambios que van a dev)
/** POST tipado al endpoint propuesto; fail-soft ante 404/red. */
async function registerPushTokenOnBackend(token: string): Promise<boolean> {
  try {
    const res = await apiRequest({
      method: 'POST',
      path: REST_ENDPOINTS.notificationsPushToken.path,
      body: JSON.stringify({
        pushToken: token,
        provider: 'EXPO',
        platform: Platform.OS,
      }),
      withAuth: true,
      withDevicePass: true,
      maxRetries: 0,
      suppressUnauthorizedHandler: true,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** DELETE tipado al logout; fail-soft. */
export async function unregisterPushTokenOnBackend(): Promise<void> {
  if (!pushRegisterEnabled()) return;
  try {
    await apiRequest({
      method: 'DELETE',
      path: REST_ENDPOINTS.notificationsPushTokenDelete.path,
      withAuth: true,
      withDevicePass: true,
      maxRetries: 0,
      suppressUnauthorizedHandler: true,
    });
  } catch {
    // Endpoint PROPUESTA o red: no bloquear logout.
  }
}

/**
 * Pide permisos y crea el canal (necesarios para las notificaciones locales del SSE).
 * Solo con flag (endpoint §7.5 aún PROPUESTA) obtiene el Expo Push Token, lo guarda en
 * SecureStore y lo registra en el backend.
 */
export async function registerLocalPushToken(): Promise<PushRegistrationResult> {
  const backendRegisterEnabled = pushRegisterEnabled();
<<<<<<< HEAD
=======
  const empty: PushRegistrationResult = {
    token: null,
    deviceToken: null,
    granted: false,
    backendRegisterEnabled,
    backendRegistered: false,
  };

  await hydratePushRegistrationStatus();
  await persistStatus({
    ...snapshot,
    backendRegisterEnabled,
    backendRegistered: false,
    hasExpoToken: false,
    hasDeviceToken: false,
    pending: true,
    error: false,
  });
>>>>>>> 83ca5f4 (wip: cambios que van a dev)

  if (Platform.OS === 'web') {
    return { token: null, granted: false, backendRegisterEnabled, backendRegistered: false };
  }

  const Notifications = getNotifications();
  if (!Notifications) {
    return { token: null, granted: false, backendRegisterEnabled, backendRegistered: false };
  }

  try {
    const current = await Notifications.getPermissionsAsync();
    let status = current.status;
    if (status !== 'granted') {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== 'granted') {
      return { token: null, granted: false, backendRegisterEnabled, backendRegistered: false };
    }

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'KM CERO',
        importance: Notifications.AndroidImportance.DEFAULT,
      }).catch(() => undefined);
    }

    // Permiso + canal bastan para las notificaciones locales del SSE. El token Expo Push
    // contacta con los servidores de Expo: solo si el push remoto está habilitado.
    if (!backendRegisterEnabled) {
      return { token: null, granted: true, backendRegisterEnabled, backendRegistered: false };
    }

    const pid = projectId();
    const tokenRes = await Notifications.getExpoPushTokenAsync(
      pid ? { projectId: pid } : undefined,
    );
    const token = tokenRes.data ?? null;
    if (token) {
      await SecureStore.setItemAsync(EXPO_PUSH_TOKEN_KEY, token).catch(() => undefined);
    }

    const backendRegistered = token ? await registerPushTokenOnBackend(token) : false;

    return { token, granted: true, backendRegisterEnabled, backendRegistered };
  } catch (err) {
    logError(err, 'push.register');
    return { token: null, granted: false, backendRegisterEnabled, backendRegistered: false };
  }
}

export async function getStoredExpoPushToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(EXPO_PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Handlers básicos: respuesta a tap (deep link futuro) y recepción en foreground. */
export function attachPushHandlers(opts?: {
  onResponse?: (data: Record<string, unknown>) => void;
}): () => void {
  const Notifications = getNotifications();
  if (!Notifications) return () => undefined;

  const recv = Notifications.addNotificationReceivedListener(() => {
    // Foreground: SSE ya dispara banner local; no-op salvo telemetría futura.
  });
  const resp = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
    opts?.onResponse?.(data);
  });
  return () => {
    recv.remove();
    resp.remove();
  };
}
