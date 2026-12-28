/**
 * Cliente SSE hacia cupet-push-gateway (C3 / guía 10-push-gateway).
 * GET /api/notifications/stream + ack; reconexión con `since`; notificaciones locales.
 * `expo-notifications` se carga en runtime (tolerante a node_modules incompleto).
 */

import * as SecureStore from 'expo-secure-store';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import { API_BASE_URL, buildHeaders } from '../../api/config';
import { parseRetryAfter } from '../../api/errors';
import { apiRequest, handleSessionUnauthorized, tryRefreshSessionJwt } from '../../api/httpClient';
import { queryClient } from '../../query/queryClient';
import { queryKeys } from '../../query/keys';
import { secureStorage } from '../../security/secureStorage';
import { logError } from '../../telemetry/logger';
import {
  ALERTS_CHANNEL_ID,
  ensureAndroidNotificationChannels,
  NOTIFICATION_THREAD_IDENTIFIER,
  resolveNotificationIdentifier,
} from './pushChannels';
import { markPushShown, pushNotificationKey, wasPushShownRecently } from './pushDedupe';
import type { SsePushEvent } from './sseClient.types';
import {
  buildNotificationsStreamUrl,
  LAST_SINCE_KEY,
  resolveSinceCursorMs,
} from './sseSince';
import {
  consumeSseBuffer,
  decideSseReconnect,
  resetSseBackoffMs,
} from './sseReconnect';

export type { SsePushEvent } from './sseClient.types';
export {
  buildNotificationsStreamUrl,
  LAST_SINCE_KEY,
  resolveSinceCursorMs,
} from './sseSince';

type ExpoNotifications = typeof import('expo-notifications');

function getNotifications(): ExpoNotifications | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-notifications') as ExpoNotifications;
  } catch {
    return null;
  }
}

let handlerConfigured = false;

function ensureNotificationHandler(): void {
  if (handlerConfigured) return;
  handlerConfigured = true;
  const Notifications = getNotifications();
  if (!Notifications) return;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async (notification) => {
        try {
          const content = notification?.request?.content;
          const data = (content?.data ?? {}) as Record<string, unknown>;
          const key = pushNotificationKey({
            id: data.id,
            notificationId: data.notificationId,
            title: content?.title,
            body: content?.body,
          });
          // El evento ya se mostró por el otro camino (SSE o Expo): no duplicar banner.
          if (data.source !== 'sse' && wasPushShownRecently(key)) {
            return {
              shouldShowBanner: false,
              shouldShowList: false,
              shouldPlaySound: false,
              shouldSetBadge: false,
            };
          }
          markPushShown(key);
        } catch {
          // Ante cualquier duda, mostrar.
        }
        return {
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: true,
          shouldSetBadge: true,
        };
      },
    });
  } catch {
    // Jest / entornos sin nativo
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/** `evt.data` puede venir como objeto (productor Next) o como JSON serializado. */
function eventDataRecord(raw: unknown): Record<string, unknown> {
  const direct = asRecord(raw);
  if (direct) return direct;
  if (typeof raw !== 'string' || !raw.trim()) return {};
  try {
    return asRecord(JSON.parse(raw)) ?? {};
  } catch {
    return {};
  }
}

function invalidateForEvent(evt: SsePushEvent, eventName: string): void {
  const topic = (evt.topic ?? '').toLowerCase();
  const type = (evt.type ?? eventName ?? '').toUpperCase();

  if (topic === 'stock' || type.includes('STOCK') || type.includes('LOW_STOCK')) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.shop.root });
    void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root });
    return;
  }
  if (type.includes('ORDER') || type.includes('PAYMENT')) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.shop.cart() });
    void queryClient.invalidateQueries({ queryKey: queryKeys.orders.root });
    void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root });
    return;
  }
  if (type.includes('CART')) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.shop.cart() });
    return;
  }
  // Eventos personales genéricos: carrito + bandeja GraphQL.
  void queryClient.invalidateQueries({ queryKey: queryKeys.shop.cart() });
  void queryClient.invalidateQueries({ queryKey: queryKeys.notifications.root });
}

export class PushSseClient {
  private xhr: XMLHttpRequest | null = null;
  private stopped = false;
  private backoffMs = resetSseBackoffMs();
  private cursor = 0;
  private parseBuffer = '';
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** Un único intento de refresh de JWT por racha de 401 (se rearma con un evento válido). */
  private jwtRefreshTried = false;
  private appStateSub: { remove: () => void } | null = null;

  async start(): Promise<void> {
    this.stopped = false;
    ensureNotificationHandler();
    const Notifications = getNotifications();
    if (Platform.OS !== 'web' && Notifications) {
      await Notifications.requestPermissionsAsync().catch(() => undefined);
      if (Platform.OS === 'android') {
        await ensureAndroidNotificationChannels(Notifications);
      }
    }
    this.attachAppStateResume();
    await this.connect();
  }

  stop(): void {
    this.stopped = true;
    this.appStateSub?.remove();
    this.appStateSub = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.xhr?.abort();
    this.xhr = null;
  }

  /**
   * En background el SO suele congelar/matar el XHR SSE. Al volver a foreground
   * reabrimos el stream con `?since=` para recuperar backlog (no es push en killed).
   */
  private attachAppStateResume(): void {
    if (this.appStateSub) return;
    const onChange = (state: AppStateStatus) => {
      if (state !== 'active' || this.stopped) return;
      // Sin XHR vivo (abortado / Doze): reconectar ya, sin esperar el timer de backoff.
      if (!this.xhr) {
        if (this.reconnectTimer) {
          clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
        void this.connect();
      }
    };
    this.appStateSub = AppState.addEventListener('change', onChange);
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const jwt = await secureStorage.getJwt();
    if (!jwt) return;

    let savedSince: string | null = null;
    try {
      savedSince = await SecureStore.getItemAsync(LAST_SINCE_KEY);
    } catch {
      // SecureStore no disponible (web/tests)
    }

    const xhr = new XMLHttpRequest();
    this.xhr = xhr;
    this.cursor = 0;
    this.parseBuffer = '';

    xhr.open('GET', buildNotificationsStreamUrl(API_BASE_URL, savedSince), true);
    const headers = buildHeaders({ jwt });
    Object.entries(headers).forEach(([k, v]) => {
      try {
        xhr.setRequestHeader(k, v);
      } catch {
        // Algunas cabeceras están prohibidas en XHR (p. ej. User-Agent en web).
      }
    });
    xhr.setRequestHeader('Accept', 'text/event-stream');

    xhr.onprogress = () => {
      // Un 401/403/429 también puede traer cuerpo: solo un 200 es stream SSE.
      if (xhr.status !== 200) return;
      const chunk = xhr.responseText.slice(this.cursor);
      this.cursor = xhr.responseText.length;
      this.parseSseChunk(chunk);
    };

    xhr.onload = () => this.handleClose(xhr);
    xhr.onerror = () => this.handleClose(xhr);
    xhr.ontimeout = () => this.handleClose(xhr);
    xhr.onabort = () => this.handleClose(xhr);

    try {
      xhr.send();
    } catch (err) {
      logError(err, 'sse.connect');
      this.handleClose(xhr);
    }
  }

  private handleClose(xhr: XMLHttpRequest): void {
    if (this.stopped || this.xhr !== xhr) return;
    // onerror + onload pueden llegar ambos: procesar cada XHR una sola vez.
    this.xhr = null;
    let retryAfterSec: number | undefined;
    try {
      retryAfterSec = parseRetryAfter(xhr.getResponseHeader('retry-after'));
    } catch {
      retryAfterSec = undefined;
    }
    const decision = decideSseReconnect(xhr.status, this.backoffMs, retryAfterSec);
    if (decision.action === 'unauthorized') {
      void this.handleUnauthorized();
      return;
    }
    this.backoffMs = decision.nextBackoffMs;
    this.scheduleReconnect(decision.delayMs);
  }

  private async handleUnauthorized(): Promise<void> {
    if (this.stopped) return;
    if (!this.jwtRefreshTried) {
      this.jwtRefreshTried = true;
      if (await tryRefreshSessionJwt()) {
        this.scheduleReconnect(this.backoffMs);
        return;
      }
    }
    this.stop();
    await handleSessionUnauthorized();
  }

  private scheduleReconnect(delay: number): void {
    if (this.stopped) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect();
    }, delay);
  }

  private parseSseChunk(text: string): void {
    this.parseBuffer += text;
    const { events, rest } = consumeSseBuffer(this.parseBuffer);
    this.parseBuffer = rest;
    for (const ev of events) {
      void this.handleEvent(ev.id, ev.event, ev.data);
    }
  }

  private async handleEvent(id: string, eventName: string, rawData: string): Promise<void> {
    try {
      const parsed: unknown = JSON.parse(rawData);
      const evt = asRecord(parsed) as SsePushEvent | null;
      if (!evt) return;
      const eventId = id || evt.id || '';
      this.backoffMs = resetSseBackoffMs();
      this.jwtRefreshTried = false;

      const Notifications = getNotifications();
      // El backlog reenviado al reconectar (p. ej. al volver a abrir la app) solo
      // actualiza estado/bandeja in-app: no vuelve a publicar avisos viejos en el
      // teléfono justo después de limpiar la bandeja del sistema.
      const isReplay = evt.replay === true;
      if (Platform.OS !== 'web' && Notifications && !isReplay) {
        const dedupeKey = pushNotificationKey({
          id: eventId,
          notificationId: evt.id,
          title: evt.title,
          message: evt.message,
        });
        // El push remoto del mismo evento ya mostró banner: no duplicar.
        if (!wasPushShownRecently(dedupeKey)) {
          // El tag/identifier compartido hace que Android reemplace el aviso
          // anterior del mismo producto (stock) en la bandeja.
          const contentData: Record<string, unknown> = {
            ...evt,
            ...eventDataRecord(evt.data),
            eventName,
            source: 'sse',
          };
          const tagValue = resolveNotificationIdentifier({
            tag: contentData.tag,
            productId: contentData.productId,
            type: contentData.type ?? evt.type,
            eventName: contentData.eventName,
          });
          await Notifications.scheduleNotificationAsync({
            ...(tagValue ? { identifier: tagValue } : {}),
            content: {
              title: evt.title ?? 'KM CERO',
              body: evt.message ?? 'Tienes una nueva actualización.',
              data: contentData,
              // Grupo explícito: expo-notifications crea el resumen con el icono
              // monocromo del hijo; sin grupo Android usa el icono de la app.
              threadIdentifier: NOTIFICATION_THREAD_IDENTIFIER,
            },
            // En Android el canal va en el trigger; `trigger: null` ignora el canal HIGH.
            trigger: Platform.OS === 'android' ? { channelId: ALERTS_CHANNEL_ID } : null,
          }).catch(() => undefined);
          markPushShown(dedupeKey);
        }
      }

      try {
        await SecureStore.setItemAsync(
          LAST_SINCE_KEY,
          String(resolveSinceCursorMs(evt)),
        );
      } catch {
        // ignore
      }

      invalidateForEvent(evt, eventName);

      // Confirmar eventos personales (no broadcasts de stock).
      if (eventId && evt.topic !== 'stock') {
        await apiRequest({
          method: 'POST',
          path: '/api/notifications/ack',
          body: JSON.stringify({ id: eventId }),
          withAuth: true,
          withDevicePass: false,
          maxRetries: 0,
        }).catch(() => undefined);
      }
    } catch {
      // payload no JSON o parcial
    }
  }
}

/** Singleton de proceso: un stream por sesión de app. */
let sharedClient: PushSseClient | null = null;

export function getPushSseClient(): PushSseClient {
  if (!sharedClient) sharedClient = new PushSseClient();
  return sharedClient;
}

export function stopPushSse(): void {
  sharedClient?.stop();
}
