/**
 * i18n ligero (sin i18next): es/en + locale del dispositivo (expo-localization).
 * `es` es la fuente de claves; `en` está tipado contra ella (paridad en compilación y test).
 */

import { ApiError, isUserFacingServerMessage, looksLikeStockError } from '../api/errors';
import { en } from './en';
import { es, type I18nKey } from './es';

export type { I18nKey };
export type LocaleCode = 'es' | 'en';

function readDeviceLanguageCode(): string | undefined {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Localization = require('expo-localization') as {
      getLocales?: () => Array<{ languageCode?: string | null }>;
    };
    return Localization.getLocales?.()[0]?.languageCode ?? undefined;
  } catch {
    return undefined;
  }
}

const STRINGS: Record<LocaleCode, Record<I18nKey, string>> = { es, en };

let overrideLocale: LocaleCode | null = null;

function detectLocale(): LocaleCode {
  return readDeviceLanguageCode() === 'en' ? 'en' : 'es';
}

/** Locale activo (dispositivo o override de tests). */
export function getLocale(): LocaleCode {
  return overrideLocale ?? detectLocale();
}

/** Solo tests / depuración. */
export function setLocaleForTests(locale: LocaleCode | null): void {
  overrideLocale = locale;
}

export type I18nParams = Record<string, string | number>;

export function t(key: I18nKey, params?: I18nParams): string {
  const template = STRINGS[getLocale()][key] ?? es[key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) =>
    params[name] !== undefined ? String(params[name]) : m,
  );
}

/** Mensaje de error API → clave i18n conocida, o message crudo. */
export function tErrorCode(code: string | undefined, fallbackMessage?: string): string {
  switch (code) {
    case 'NETWORK_ERROR':
      return t('error_network');
    case 'UNAUTHENTICATED':
      return t('error_unauthenticated');
    case 'FORBIDDEN':
      return t('error_forbidden');
    case 'CLIENT_OUT_OF_SYNC':
      return t('error_out_of_sync');
    case 'CAPTCHA_INVALID':
    case 'CAPTCHA_REQUIRED':
    case 'CAPTCHA_WRONG':
    case 'CAPTCHA_REGENERATE':
      return t('error_captcha');
    case 'RATE_LIMITED':
      return t('error_rate_limited');
    case 'OUT_OF_STOCK':
    case 'INSUFFICIENT_STOCK':
      return t('error_stock');
    default:
      return fallbackMessage?.trim() || t('error_generic');
  }
}

function isTimeout(err: ApiError): boolean {
  const cause = err.cause;
  return cause instanceof Error && cause.name === 'AbortError';
}

/** Sufijo seguro de diagnóstico (código / HTTP) sin secretos ni stacks. */
function diagnosticSuffix(err: ApiError): string {
  const parts: string[] = [err.code];
  if (typeof err.serverCode === 'string' && err.serverCode && err.serverCode !== err.code) {
    parts.push(err.serverCode);
  }
  if (typeof err.httpStatus === 'number') parts.push(String(err.httpStatus));
  return ` [${parts.join('/')}]`;
}

/** Sufijo técnico solo cuando el caso lo requiere en prod (dispositivo/meta); nunca por __DEV__. */
function withDiagSuffix(base: string, err: ApiError, forceInProd = false): string {
  if (/\s\[[A-Z0-9_/]+\]$/.test(base)) return base;
  if (forceInProd) return base + diagnosticSuffix(err);
  return base;
}

function looksLikeNativeBuildRequired(message: string): boolean {
  return /kmcero-keystore|development build|EAS|Expo Go|KMCERO_BOOTSTRAP_HMAC/i.test(message);
}

function looksLikeMetaBootstrap(message: string): boolean {
  return /meta\s*\(|No se pudo leer meta|decrypt_failed|invalid_json|invalid_shape|invalid_permutation/i.test(
    message,
  );
}

/**
 * Texto para mostrar al usuario ante cualquier error. Nunca devuelve stacks ni secretos:
 * textos i18n, mensajes `userFacing`, y en fallos de dispositivo/meta un código corto.
 * Sin sufijos `[code/status]` de modo desarrollo en la UI.
 */
export function userErrorMessage(err: unknown, fallbackKey: I18nKey = 'error_generic'): string {
  if (!(err instanceof ApiError)) return t(fallbackKey);
  const serverText = err.userFacing ? err.message : null;
  switch (err.code) {
    case 'NETWORK_ERROR':
      return withDiagSuffix(t(isTimeout(err) ? 'error_timeout' : 'error_network'), err);
    case 'UNAUTHENTICATED':
      // Credenciales inválidas / sesión: texto limpio. Sin sufijo [code/401] en UI.
      return serverText ?? t('error_unauthenticated');
    case 'FORBIDDEN':
      return withDiagSuffix(serverText ?? t('error_forbidden'), err);
    case 'EMAIL_NOT_VERIFIED':
      return withDiagSuffix(t('error_email_not_verified'), err);
    case 'ACCOUNT_BANNED':
      return withDiagSuffix(t('error_banned'), err);
    case 'CLIENT_OUT_OF_SYNC':
      return withDiagSuffix(t('error_out_of_sync'), err, true);
    case 'CAPTCHA_WRONG':
    case 'CAPTCHA_REGENERATE':
      return withDiagSuffix(t('error_captcha'), err);
    case 'REGISTRATION_DISABLED':
      return withDiagSuffix(t('register_closed_body'), err);
    case 'FORBIDDEN_EMPTY':
      return withDiagSuffix(t('error_device_check'), err, true);
    case 'NOT_FOUND_EMPTY':
      return withDiagSuffix(t('error_meta_path'), err, true);
    case 'RATE_LIMITED': {
      const sec = err.retryAfterSec;
      if (typeof sec === 'number' && sec > 0) {
        return withDiagSuffix(t('error_rate_limited_wait', { seconds: Math.ceil(sec) }), err);
      }
      return withDiagSuffix(t('error_rate_limited'), err);
    }
    case 'SERVICE_UNAVAILABLE':
      return withDiagSuffix(t('error_service_unavailable'), err);
    case 'TM_REGISTER_PENDING':
      return withDiagSuffix(t('tm_register_pending'), err);
    case 'HUMAN_PASS_REQUIRED':
      return withDiagSuffix(t('error_human_pass'), err);
    case 'PAY_OUTCOME_UNKNOWN':
      return withDiagSuffix(t('pay_uncertain_no_order'), err);
    case 'OUT_OF_STOCK': {
      const stockText =
        serverText ??
        (looksLikeStockError(err.message) && isUserFacingServerMessage(err.message)
          ? err.message
          : null) ??
        t('error_stock');
      return withDiagSuffix(stockText, err);
    }
    case 'BAD_USER_INPUT':
      if (looksLikeStockError(err.message, err.serverCode)) {
        return withDiagSuffix(serverText ?? t('error_stock'), err);
      }
      return withDiagSuffix(serverText ?? t('error_bad_input'), err);
    default: {
      if (looksLikeStockError(err.message, err.serverCode)) {
        return withDiagSuffix(serverText ?? t('error_stock'), err);
      }
      if (looksLikeNativeBuildRequired(err.message)) {
        return withDiagSuffix(t('error_native_build_required'), err, true);
      }
      if (looksLikeMetaBootstrap(err.message)) {
        return withDiagSuffix(t('error_meta_bootstrap'), err, true);
      }
      return withDiagSuffix(serverText ?? t(fallbackKey), err);
    }
  }
}

function hasKey(key: string): key is I18nKey {
  return Object.prototype.hasOwnProperty.call(es, key);
}

/** Etiqueta del estado del pedido (enum OrderStatus del backend). */
export function orderStatusLabel(status: string | null | undefined): string {
  const key = `order_status_${(status ?? '').toUpperCase()}`;
  return hasKey(key) ? t(key) : t('status_unknown');
}

/** Etiqueta del estado de pago (enum PaymentStatus; `PAID` es alias de COMPLETED en TM). */
export function paymentStatusLabel(status: string | null | undefined): string {
  const up = (status ?? '').toUpperCase();
  const key = `pay_status_${up === 'PAID' ? 'COMPLETED' : up}`;
  return hasKey(key) ? t(key) : t('status_unknown');
}

export function formatMoney(amount: number | null | undefined): string {
  const n = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return `$${n.toFixed(2)} USD`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  try {
    return new Date(ms).toLocaleString(getLocale() === 'en' ? 'en-US' : 'es-ES', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace('T', ' ');
  }
}

export const i18nResources = STRINGS;
