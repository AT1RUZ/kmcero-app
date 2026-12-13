/**
 * Telemetría: Sentry gated por EXPO_PUBLIC_SENTRY_DSN + APP_ENV (03 §5.7 / 04 P2).
 * Nunca loguear JWT, x-cs, x-dp ni PoP.
 */

import { APP_ENV, API_BASE_URL, APP_VERSION_NAME, buildHeaders } from '../api/config';
import { scrubBreadcrumb, scrubEvent, scrubText, type ScrubbableEvent } from './scrub';

const SENTRY_DSN = (process.env.EXPO_PUBLIC_SENTRY_DSN ?? '').trim();

let sentryReady = false;

/** Canales de diagnóstico Metro (__DEV__). Prefijo uniforme `[kmcero:<channel>]`. */
export type DiagChannel =
  | 'boot'
  | 'meta'
  | 'attest'
  | 'captcha'
  | 'shop'
  | 'login'
  | 'cart'
  | 'altcha'
  | 'auth'
  | 'orders';

/**
 * Log de diagnóstico para Metro. Solo en `__DEV__`.
 * Pasar solo bools/números/códigos cortos — nunca HMAC, JWT, x-cs, x-dp completo ni claves.
 */
export function diag(channel: DiagChannel, message: string, extra?: Record<string, unknown>): void {
  if (!__DEV__) return;
  // eslint-disable-next-line no-console
  if (extra !== undefined) {
    console.warn(`[kmcero:${channel}] ${message}`, extra);
  } else {
    console.warn(`[kmcero:${channel}] ${message}`);
  }
}

/** Resumen seguro de un error para diag (code/status/mensaje corto). */
export function diagErrorFields(err: unknown): { code?: string; status?: number; message: string } {
  if (err && typeof err === 'object') {
    const e = err as { code?: unknown; httpStatus?: unknown; message?: unknown; name?: unknown };
    const code = typeof e.code === 'string' ? e.code : undefined;
    const status = typeof e.httpStatus === 'number' ? e.httpStatus : undefined;
    const raw = typeof e.message === 'string' ? e.message : String(err);
    return { code, status, message: scrubText(raw).slice(0, 160) };
  }
  return { message: scrubText(String(err)).slice(0, 160) };
}

function shouldInitSentry(): boolean {
  if (!SENTRY_DSN) return false;
  // Permitido en production / preview / development si hay DSN (EAS Secrets → env de build).
  return true;
}

export function initTelemetry(): void {
  if (!shouldInitSentry() || sentryReady) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Sentry = require('@sentry/react-native') as typeof import('@sentry/react-native');
    Sentry.init({
      dsn: SENTRY_DSN,
      environment: APP_ENV,
      release: `kmcero-app@${APP_VERSION_NAME}`,
      tracesSampleRate: APP_ENV === 'production' ? 0.15 : 1.0,
      enableAutoSessionTracking: true,
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      beforeSend(event) {
        return scrubEvent(event as ScrubbableEvent) as typeof event;
      },
      beforeBreadcrumb(breadcrumb) {
        return scrubBreadcrumb(breadcrumb);
      },
    });
    sentryReady = true;
  } catch (err) {
    if (__DEV__) {
      // eslint-disable-next-line no-console
      console.warn('[kmcero:sentry] init failed', err);
    }
  }
}

export function logError(error: unknown, context: string): void {
  if (__DEV__) {
    // eslint-disable-next-line no-console
    console.warn(`[kmcero:${context}]`, error instanceof Error ? error.message : error);
  }
  if (sentryReady) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Sentry = require('@sentry/react-native') as typeof import('@sentry/react-native');
      Sentry.withScope((scope) => {
        scope.setTag('context', context);
        Sentry.captureException(error instanceof Error ? error : new Error(String(error)));
      });
    } catch {
      // ignore
    }
  }
}

export async function logErrorToBackend(error: unknown, context: string): Promise<void> {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeMsg = scrubText(`[mobile:${APP_VERSION_NAME}:${context}] ${rawMessage}`).slice(0, 300);

  if (sentryReady) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const Sentry = require('@sentry/react-native') as typeof import('@sentry/react-native');
      Sentry.captureException(error instanceof Error ? error : new Error(safeMsg));
    } catch {
      // ignore
    }
  }

  await fetch(`${API_BASE_URL}/api/log-client-error`, {
    method: 'POST',
    headers: {
      ...buildHeaders({ json: true }),
    },
    body: JSON.stringify({ message: safeMsg }),
  }).catch(() => undefined);
}

export function isSentryEnabled(): boolean {
  return sentryReady;
}
