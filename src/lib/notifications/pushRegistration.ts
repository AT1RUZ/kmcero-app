/**
 * Registro del token de push remoto (04 §5.11 + 05 §7.5 / v0.3.0).
 *
 * Backend: SSE + push remoto.
 * - Android → token FCM nativo (`getDevicePushTokenAsync`) y `provider: 'FCM'`.
 *   `exp.host` responde 403 desde Cuba (IP/país), así que no se usa en Android.
 * - iOS → token Expo (`getExpoPushTokenAsync`) y `provider: 'EXPO'`.
 *
 * El registro del token remoto está activado por defecto; solo se apaga con
 * `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=false|0|off`. Con el registro activo se hace
 * `POST /api/notifications/push-token` (fail-soft si 404/red).
 *
 * Siempre: permisos + canales Android HIGH — necesarios para banners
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

/**
 * Proveedor con el que se registra el token remoto.
 * Android → FCM nativo (`getDevicePushTokenAsync`), porque `exp.host` está
 * bloqueado desde Cuba y FCM llega directo a Google.
 * iOS → Expo Push (APNs vía exp.host).
 */
export type PushProvider = 'EXPO' | 'FCM' | 'APNS';

export type PushRegistrationResult = {
  /** Token remoto registrado (Expo o FCM según plataforma). */
  token: string | null;
  /** Token nativo FCM/APNs si el SO lo entregó (opcional; suele fallar sin GMS). */
  deviceToken: string | null;
  /** Permiso concedido. */
  granted: boolean;
  /**
   * `true` si el registro remoto está habilitado (por defecto). Solo se apaga con
   * `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=false|0|off`. El POST se intenta entonces;
   * hoy el backend es PROPUESTA → 404 no rompe la app.
   */
  backendRegisterEnabled: boolean;
  /** `true` si el POST al backend respondió 2xx. */
  backendRegistered: boolean;
  /** Proveedor del token registrado (null si no se registró). */
  registeredProvider: PushProvider | null;
};

/** Estado durable para la card de Configuración (memoria + SecureStore). */
export type PushRegistrationSnapshot = {
  granted: boolean;
  backendRegisterEnabled: boolean;
  backendRegistered: boolean;
  hasExpoToken: boolean;
  hasDeviceToken: boolean;
  /** Proveedor del token registrado (null si no se registró). */
  registeredProvider: PushProvider | null;
  /** Motivo corto del último fallo de token (sin tokens ni datos privados). */
  lastError: string | null;
  /** Registro en curso (antes del primer resultado o reintento). */
  pending: boolean;
  /** Último intento falló de forma inesperada (permisos/token/exception). */
  error: boolean;
  updatedAt: number | null;
};

/** Proveedor por plataforma (misma decisión que el resto de APKs en Cuba). */
export function pushProviderForPlatform(platform: string): PushProvider | null {
  if (platform === 'android') return 'FCM';
  if (platform === 'ios') return 'EXPO';
  return null;
}

/**
 * Resumen corto y sin secretos de un error de token, para mostrarlo en la card.
 * Los errores de expo-notifications traen `code` (`ERR_...`) y `message`.
 */
export function describePushError(err: unknown): string {
  if (!err || typeof err !== 'object') return 'Error desconocido al obtener el token.';
  const raw = err as { code?: unknown; message?: unknown };
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  const message = typeof raw.message === 'string' ? raw.message.trim() : '';
  const text = [code, message].filter(Boolean).join(': ');
  if (!text) return 'Error desconocido al obtener el token.';
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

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
  registeredProvider: null,
  lastError: null,
  pending: false,
  error: false,
  updatedAt: null,
};

let hydrationInFlight: Promise<PushRegistrationSnapshot> | null = null;
let registrationInFlight: Promise<PushRegistrationResult> | null = null;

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
  const raw = (process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER ?? '').trim().toLowerCase();
  return raw !== 'false' && raw !== '0' && raw !== 'off';
}

function emitStatus(): void {
  const copy = { ...snapshot };
  for (const fn of statusListeners) {
    try {
      fn(copy);
    } catch {
      // Un listener defectuoso no debe tumbar el registro ni la persistencia.
    }
  }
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
  if (hydrationInFlight) return hydrationInFlight;
  hydrationInFlight = doHydratePushRegistrationStatus();
  return hydrationInFlight;
}

async function doHydratePushRegistrationStatus(): Promise<PushRegistrationSnapshot> {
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
        registeredProvider:
          stored.registeredProvider === 'EXPO' ||
          stored.registeredProvider === 'FCM' ||
          stored.registeredProvider === 'APNS'
            ? stored.registeredProvider
            : null,
        lastError: typeof stored.lastError === 'string' ? stored.lastError : null,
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
async function registerPushTokenOnBackend(
  token: string,
  provider: PushProvider,
): Promise<boolean> {
  try {
    const installationId = await readInstallationId();
    const body: Record<string, string> = {
      pushToken: token,
      provider,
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
 * Con el registro remoto habilitado (por defecto) obtiene el Expo Push Token, lo guarda
 * en SecureStore y lo registra en el backend (endpoint §7.5 / v0.3.0).
 *
 * Idempotente por concurrencia: varias llamadas simultáneas (boot + auth, StrictMode,
 * remount por ErrorBoundary) comparten la misma promesa → un solo POST.
 */
export async function registerLocalPushToken(): Promise<PushRegistrationResult> {
  if (registrationInFlight) return registrationInFlight;
  registrationInFlight = doRegisterLocalPushToken().finally(() => {
    registrationInFlight = null;
  });
  return registrationInFlight;
}

async function doRegisterLocalPushToken(): Promise<PushRegistrationResult> {
  const backendRegisterEnabled = pushRegisterEnabled();
  const empty: PushRegistrationResult = {
    token: null,
    deviceToken: null,
    granted: false,
    backendRegisterEnabled,
    backendRegistered: false,
    registeredProvider: null,
  };

  await hydratePushRegistrationStatus();
  // No se borra `backendRegistered`/tokens hidratados: el estado se reemplaza
  // cuando llega el resultado real, evitando parpadeos y re-POST innecesarios.
  await persistStatus({
    ...snapshot,
    backendRegisterEnabled,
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
        registeredProvider: null,
        lastError: null,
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

    // Permiso + canal bastan para las notificaciones locales del SSE. El token remoto
    // solo se pide si el push remoto está habilitado en este build.
    if (!backendRegisterEnabled) {
      await persistStatus({
        granted: true,
        backendRegisterEnabled,
        backendRegistered: false,
        hasExpoToken: false,
        hasDeviceToken: Boolean(deviceToken),
        registeredProvider: null,
        lastError: null,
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
        registeredProvider: null,
      };
    }

    // Android → token FCM nativo: exp.host está bloqueado en Cuba (403 por IP/país),
    // mientras que Google sí responde al teléfono y al servidor.
    // iOS → token Expo (APNs vía exp.host).
    const provider = pushProviderForPlatform(Platform.OS);
    let token: string | null = null;
    let lastError: string | null = null;

    if (provider === 'FCM') {
      token = deviceToken;
      if (!token) {
        lastError =
          'No se obtuvo el token FCM del teléfono (Google Play Services no disponible).';
      }
    } else if (provider === 'EXPO') {
      try {
        const pid = projectId();
        const tokenRes = await Notifications.getExpoPushTokenAsync(
          pid ? { projectId: pid } : undefined,
        );
        token = tokenRes.data ?? null;
        if (token) {
          await SecureStore.setItemAsync(EXPO_PUSH_TOKEN_KEY, token).catch(() => undefined);
        }
      } catch (err) {
        lastError = describePushError(err);
      }
    }

    const backendRegistered =
      token && provider ? await registerPushTokenOnBackend(token, provider) : false;

    const result: PushRegistrationResult = {
      token,
      deviceToken,
      granted: true,
      backendRegisterEnabled,
      backendRegistered,
      registeredProvider: backendRegistered ? provider : null,
    };

    await persistStatus({
      granted: true,
      backendRegisterEnabled,
      backendRegistered,
      hasExpoToken: provider === 'EXPO' && Boolean(token),
      hasDeviceToken: Boolean(deviceToken),
      registeredProvider: backendRegistered ? provider : null,
      lastError,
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
      lastError: describePushError(err),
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
 * Quita de la barra/centro del sistema las notificaciones ya presentadas y
 * deja el badge en 0. No toca la bandeja in-app ni notificaciones programadas.
 * Fail-soft: web, nativo ausente o error no deben afectar la app.
 */
export async function dismissPresentedNotifications(): Promise<void> {
  if (Platform.OS === 'web') return;
  const Notifications = getNotifications();
  if (!Notifications) return;
  try {
    if (typeof Notifications.dismissAllNotificationsAsync === 'function') {
      await Notifications.dismissAllNotificationsAsync();
    }
  } catch {
    // ignore
  }
  try {
    if (typeof Notifications.setBadgeCountAsync === 'function') {
      await Notifications.setBadgeCountAsync(0);
    }
  } catch {
    // ignore
  }
}

/** Cold-start de notificación: procesar solo una vez por proceso (evita re-navegar en cada re-attach). */
let coldStartHandled = false;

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
    // Al tocar un aviso la app entra en primer plano: retirar el resto de la bandeja.
    void dismissPresentedNotifications();
    const route = resolveNotificationDataToRoute(data);
    if (route) setPendingNotificationRoute(route);
    opts?.onResponse?.(data);
  };

  let recv: { remove: () => void } | null = null;
  let resp: { remove: () => void } | null = null;
  try {
    recv = Notifications.addNotificationReceivedListener(() => {
      // Foreground: SSE ya dispara banner local; no-op ante push remoto (evitar doble banner).
    });
    resp = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = (response.notification.request.content.data ?? {}) as Record<string, unknown>;
      handleData(data);
    });
  } catch {
    // Si el segundo listener falla, liberar el primero para no acumular fugas.
    recv?.remove();
    return () => undefined;
  }

  // Cold start: el usuario abrió la app tocando una notificación. Solo una vez.
  if (!coldStartHandled) {
    coldStartHandled = true;
    void Notifications.getLastNotificationResponseAsync()
      .then((last) => {
        if (!last) return;
        const data = (last.notification.request.content.data ?? {}) as Record<string, unknown>;
        handleData(data);
      })
      .catch(() => undefined);
  }

  return () => {
    recv?.remove();
    resp?.remove();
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
        const provider = pushProviderForPlatform(Platform.OS);
        const tokenToRegister =
          provider === 'FCM' ? rotated : provider === 'EXPO' ? await getStoredExpoPushToken() : null;
        if (!provider || !tokenToRegister) return;
        const registered = await registerPushTokenOnBackend(tokenToRegister, provider);
        if (registered) {
          await persistStatus({
            ...snapshot,
            backendRegistered: true,
            registeredProvider: provider,
            lastError: null,
            updatedAt: Date.now(),
          });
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
