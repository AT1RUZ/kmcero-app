/**
 * Registro local de token Expo Push (04 §5.11 + 05 §7.5 / v0.3.0).
 *
 * Backend actual (hasta S2): solo SSE — sin FCM/Expo Push.
 * Con `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` intenta
 * `POST /api/notifications/push-token` (fail-soft si 404/red).
 *
 * Siempre (sin flag): permisos + canales Android HIGH — necesarios para banners
 * locales del SSE en foreground y para estar listos cuando el servidor implemente §7.5.
 */

import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { REST_ENDPOINTS } from '../../api/endpoints';
import { apiRequest } from '../../api/httpClient';
import { secureStorage } from '../../security/secureStorage';
import { logError } from '../../telemetry/logger';
import {
  consumePendingNotificationRoute,
  resolveNotificationDataToRoute,
  setPendingNotificationRoute,
} from './notificationRoute';
import { ensureAndroidNotificationChannels } from './pushChannels';

const EXPO_PUSH_TOKEN_KEY = 'kmcero.notif.expo_push_token';
const DEVICE_PUSH_TOKEN_KEY = 'kmcero.notif.device_push_token';
const PUSH_STATUS_KEY = 'kmcero.notif.push_registration_status';

export type PushRegistrationResult = {
  /** Token Expo Push (`ExponentPushToken[...]`) si se obtuvo. */
  token: string | null;
  /** Token nativo FCM/APNs si el SO lo entregó (opcional; suele fallar sin GMS). */
  deviceToken: string | null;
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

/** Estado durable para la card de Configuración (memoria + SecureStore). */
export type PushRegistrationSnapshot = {
  granted: boolean;
  backendRegisterEnabled: boolean;
  backendRegistered: boolean;
  hasExpoToken: boolean;
  hasDeviceToken: boolean;
  /** Registro en curso (antes del primer resultado o reintento). */
  pending: boolean;
  /** Último intento falló de forma inesperada (permisos/token/exception). */
  error: boolean;
  updatedAt: number | null;
};

export type PushRegistrationUiState =
  | 'pending'
  | 'flag_off'
  | 'permission_denied'
  | 'registered'
  | 'local_only'
  | 'error'
  | 'idle';

type ExpoNotifications = typeof import('expo-notifications');
type StatusListener = (snapshot: PushRegistrationSnapshot) => void;

const statusListeners = new Set<StatusListener>();

let snapshot: PushRegistrationSnapshot = {
  granted: false,
  backendRegisterEnabled: pushRegisterEnabled(),
  backendRegistered: false,
  hasExpoToken: false,
  hasDeviceToken: false,
  pending: false,
  error: false,
  updatedAt: null,
};

let statusHydrated = false;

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

/**
 * Token nativo (FCM/APNs). Fail-soft: sin Google Play Services devuelve null.
 * Se guarda en SecureStore para diagnóstico aunque el registro remoto falle.
 */
async function readDevicePushToken(Notifications: ExpoNotifications): Promise<string | null> {
  try {
    const device = await Notifications.getDevicePushTokenAsync();
    const token = typeof device?.data === 'string' ? device.data : null;
    if (token) {
      await SecureStore.setItemAsync(DEVICE_PUSH_TOKEN_KEY, token).catch(() => undefined);
    }
    return token;
  } catch {
    return null;
  }
}

/** POST tipado al endpoint propuesto; fail-soft ante 404/red. */
async function registerPushTokenOnBackend(token: string): Promise<boolean> {
  try {
    const installationId = await readInstallationId();
    const body: Record<string, string> = {
      pushToken: token,
      provider: 'EXPO',
      platform: Platform.OS,
    };
    if (installationId) body.installationId = installationId;

    const res = await apiRequest({
      method: 'POST',
      path: REST_ENDPOINTS.notificationsPushToken.path,
      body: JSON.stringify(body),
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

/** DELETE tipado al logout; fail-soft. Incluye installationId si está disponible. */
export async function unregisterPushTokenOnBackend(): Promise<void> {
  if (!pushRegisterEnabled()) return;
  try {
    const installationId = await readInstallationId();
    const body = installationId ? JSON.stringify({ installationId }) : undefined;
    await apiRequest({
      method: 'DELETE',
      path: REST_ENDPOINTS.notificationsPushTokenDelete.path,
      body,
      withAuth: true,
      withDevicePass: true,
      maxRetries: 0,
      suppressUnauthorizedHandler: true,
    });
  } catch {
    // Endpoint PROPUESTA o red: no bloquear logout.
  } finally {
    await persistStatus({
      ...snapshot,
      backendRegisterEnabled: pushRegisterEnabled(),
      backendRegistered: false,
      pending: false,
      updatedAt: Date.now(),
    });
  }
}

/**
 * Pide permisos y crea canales (necesarios para las notificaciones locales del SSE).
 * Solo con flag (endpoint §7.5 / v0.3.0) obtiene el Expo Push Token, lo guarda en
 * SecureStore y lo registra en el backend.
 */
export async function registerLocalPushToken(): Promise<PushRegistrationResult> {
  const backendRegisterEnabled = pushRegisterEnabled();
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

  if (Platform.OS === 'web') {
    await persistStatus({
      ...snapshot,
      granted: false,
      backendRegisterEnabled,
      backendRegistered: false,
      hasExpoToken: false,
      hasDeviceToken: false,
      pending: false,
      error: false,
      updatedAt: Date.now(),
    });
    return empty;
  }

  const Notifications = getNotifications();
  if (!Notifications) {
    await persistStatus({
      ...snapshot,
      granted: false,
      backendRegisterEnabled,
      backendRegistered: false,
      pending: false,
      error: true,
      updatedAt: Date.now(),
    });
    return empty;
  }

  let deviceToken: string | null = null;

  try {
    const current = await Notifications.getPermissionsAsync();
    let status = current.status;
    if (status !== 'granted') {
      const asked = await Notifications.requestPermissionsAsync();
      status = asked.status;
    }
    if (status !== 'granted') {
      await persistStatus({
        granted: false,
        backendRegisterEnabled,
        backendRegistered: false,
        hasExpoToken: false,
        hasDeviceToken: false,
        pending: false,
        error: false,
        updatedAt: Date.now(),
      });
      return empty;
    }

    if (Platform.OS === 'android') {
      await ensureAndroidNotificationChannels(Notifications);
    }

    // Token nativo (FCM/APNs): se pide siempre, antes del token Expo, para que un fallo
    // del registro remoto no oculte su estado real. Fail-soft sin Google Play Services.
    deviceToken = await readDevicePushToken(Notifications);

    // Permiso + canal bastan para las notificaciones locales del SSE. El token Expo Push
    // contacta con los servidores de Expo: solo si el push remoto está habilitado.
    if (!backendRegisterEnabled) {
      await persistStatus({
        granted: true,
        backendRegisterEnabled,
        backendRegistered: false,
        hasExpoToken: false,
        hasDeviceToken: Boolean(deviceToken),
        pending: false,
        error: false,
        updatedAt: Date.now(),
      });
      return {
        token: null,
        deviceToken,
        granted: true,
        backendRegisterEnabled,
        backendRegistered: false,
      };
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

    const result: PushRegistrationResult = {
      token,
      deviceToken,
      granted: true,
      backendRegisterEnabled,
      backendRegistered,
    };

    await persistStatus({
      granted: true,
      backendRegisterEnabled,
      backendRegistered,
      hasExpoToken: Boolean(token),
      hasDeviceToken: Boolean(deviceToken),
      pending: false,
      // 404/red → local_only en UI (fail-soft esperado hasta S2); no es error de app.
      error: false,
      updatedAt: Date.now(),
    });

    return result;
  } catch (err) {
    logError(err, 'push.register');
    await persistStatus({
      ...snapshot,
      backendRegisterEnabled,
      hasDeviceToken: Boolean(deviceToken),
      pending: false,
      error: true,
      updatedAt: Date.now(),
    });
    return { ...empty, deviceToken };
  }
}

export async function getStoredExpoPushToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(EXPO_PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function getStoredDevicePushToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(DEVICE_PUSH_TOKEN_KEY);
  } catch {
    return null;
  }
}

/**
 * Handlers: recepción en foreground (no-op; SSE ya muestra banner) + tap (navega).
 * También captura la última respuesta en cold-start si el SO la entregó al abrir.
 *
 * Background/killed: el SO muestra el banner remoto (Expo→FCM); el tap llega por
 * `addNotificationResponseReceivedListener` / `getLastNotificationResponseAsync`.
 * No duplicar banner en foreground si también llega push remoto.
 */
export function attachPushHandlers(opts?: {
  onResponse?: (data: Record<string, unknown>) => void;
}): () => void {
  const Notifications = getNotifications();
  if (!Notifications) return () => undefined;

  const handleData = (data: Record<string, unknown>) => {
    const route = resolveNotificationDataToRoute(data);
    if (route) setPendingNotificationRoute(route);
    opts?.onResponse?.(data);
  };

  const recv = Notifications.addNotificationReceivedListener(() => {
    // Foreground: SSE ya dispara banner local; no-op ante push remoto (evitar doble banner).
  });
  const resp = Notifications.addNotificationResponseReceivedListener((response) => {
    const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
    handleData(data);
  });

  // Cold start: el usuario abrió la app tocando una notificación.
  void Notifications.getLastNotificationResponseAsync()
    .then((last) => {
      if (!last) return;
      const data = (last.notification.request.content.data ?? {}) as Record<string, unknown>;
      handleData(data);
    })
    .catch(() => undefined);

  return () => {
    recv.remove();
    resp.remove();
  };
}

/**
 * FCM/APNs puede rotar el token nativo (reinstalación, limpieza de datos, etc.).
 * Refrescamos el token guardado y, si había registro remoto, lo volvemos a enviar.
 */
export function attachPushTokenListener(): () => void {
  if (Platform.OS === 'web') return () => undefined;
  const Notifications = getNotifications();
  if (!Notifications || typeof Notifications.addPushTokenListener !== 'function') {
    return () => undefined;
  }
  try {
    const sub = Notifications.addPushTokenListener((device) => {
      void (async () => {
        const rotated = typeof device?.data === 'string' ? device.data : null;
        if (!rotated) return;
        await SecureStore.setItemAsync(DEVICE_PUSH_TOKEN_KEY, rotated).catch(() => undefined);
        await persistStatus({ ...snapshot, hasDeviceToken: true, updatedAt: Date.now() });
        if (!pushRegisterEnabled()) return;
        const expoToken = await getStoredExpoPushToken();
        if (!expoToken) return;
        const registered = await registerPushTokenOnBackend(expoToken);
        if (registered) {
          await persistStatus({ ...snapshot, backendRegistered: true, updatedAt: Date.now() });
        }
      })().catch((err) => logError(err, 'push.rotate'));
    });
    return () => {
      try {
        sub.remove();
      } catch {
        // ignore
      }
    };
  } catch {
    return () => undefined;
  }
}

export { consumePendingNotificationRoute };
