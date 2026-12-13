/**
 * i18n ligero (sin i18next): es/en + locale del dispositivo (expo-localization).
 * `es` es la fuente de claves; `en` está tipado contra ella (paridad en compilación y test).
 */

import { getAttestDiagFlags } from '../api/attest';
import { APP_CHANNEL, APP_VERSION_CODE, POP_ORIGIN } from '../api/config';
import { ApiError, isUserFacingServerMessage, looksLikeStockError } from '../api/errors';
import {
  hasOpaqueWrapSaltFromEnv,
  hasTransportBootstrapKeyFromEnv,
} from '../security/crypto/transportKey';
import { hasNativeBootstrapHmacConfigured } from '../security/nativeKeystore';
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

/** Locale activo (preferencia usuario / tests, o dispositivo). */
export function getLocale(): LocaleCode {
  return overrideLocale ?? detectLocale();
}

/**
 * Override de locale (`null` = volver al idioma del dispositivo).
 * La persistencia AsyncStorage la gestiona `LocaleProvider`.
 */
export function setLocale(locale: LocaleCode | null): void {
  overrideLocale = locale;
}

/** Solo tests / depuración. */
export function setLocaleForTests(locale: LocaleCode | null): void {
  setLocale(locale);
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

/** Meta / transport bootstrap sin ApiError (p. ej. MetaError o SecurityConfigError crudos). */
function isMetaLikeError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; variable?: string };
  if (e.name === 'MetaError') return true;
  if (
    e.name === 'SecurityConfigError' &&
    typeof e.variable === 'string' &&
    /TRANSPORT|OPAQUE/i.test(e.variable)
  ) {
    return true;
  }
  return typeof e.message === 'string' && looksLikeMetaBootstrap(e.message);
}

/**
 * Código corto meta/attest/env para Alert en release (sin secretos ni stacks).
 * Recorre `cause` por si el ApiError envuelve MetaError.
 */
export function captchaLoadDiagCode(err: unknown): string | null {
  let cur: unknown = err;
  const seen = new Set<unknown>();
  while (cur && typeof cur === 'object' && !seen.has(cur)) {
    seen.add(cur);
    const e = cur as {
      name?: string;
      code?: string;
      message?: string;
      variable?: string;
      cause?: unknown;
      serverCode?: string;
    };
    if (e.name === 'MetaError' && typeof e.code === 'string' && e.code) {
      return `meta/${e.code}`;
    }
    if (e.name === 'SecurityConfigError' && typeof e.variable === 'string' && e.variable) {
      return e.variable;
    }
    if (typeof e.message === 'string') {
      const metaInMsg = e.message.match(/meta\s*\(([a-z0-9_]+)\)/i);
      if (metaInMsg) return `meta/${metaInMsg[1]}`;
      const missingVar = e.message.match(/falta\s+(EXPO_PUBLIC_[A-Z0-9_]+|KMCERO_BOOTSTRAP_HMAC)/i);
      if (missingVar) return missingVar[1];
      if (/attest/i.test(e.message) && typeof e.code === 'string' && e.code) {
        return `attest/${e.code}`;
      }
    }
    if (
      typeof e.code === 'string' &&
      /^(FORBIDDEN_EMPTY|BAD_REQUEST_EMPTY|NOT_FOUND_EMPTY|CLIENT_OUT_OF_SYNC)$/.test(e.code)
    ) {
      return e.code;
    }
    if (typeof e.serverCode === 'string' && /attest|meta|transport/i.test(e.serverCode)) {
      return e.serverCode;
    }
    cur = e.cause;
  }
  return null;
}

/** Fase del pipeline login/register: meta → attest → GET captcha (SVG challenge). */
export type CaptchaLoadPhase = 'meta' | 'attest' | 'challenge';

/** Inferencia de fase para diagnóstico en Alert (sin secretos). */
export function captchaLoadFailurePhase(err: unknown): CaptchaLoadPhase {
  let cur: unknown = err;
  const seen = new Set<unknown>();
  while (cur && typeof cur === 'object' && !seen.has(cur)) {
    seen.add(cur);
    const e = cur as {
      name?: string;
      code?: string;
      message?: string;
      variable?: string;
      action?: string;
      cause?: unknown;
      captchaLoadStep?: string;
    };
    // Etiqueta explícita de `fetchCaptcha` (attest previo vs GET SVG).
    if (e.captchaLoadStep === 'attest') return 'attest';
    if (e.captchaLoadStep === 'challenge') {
      // 400/403 vacío en el GET tras dp suele ser PoP/middleware: seguir reportando attest.
      if (e.code === 'FORBIDDEN_EMPTY' || e.code === 'BAD_REQUEST_EMPTY') return 'attest';
      return 'challenge';
    }
    if (e.name === 'MetaError') return 'meta';
    if (
      e.name === 'SecurityConfigError' &&
      typeof e.variable === 'string' &&
      /TRANSPORT|OPAQUE/i.test(e.variable)
    ) {
      return 'meta';
    }
    if (
      e.name === 'SecurityConfigError' &&
      typeof e.variable === 'string' &&
      /KMCERO_BOOTSTRAP_HMAC/i.test(e.variable)
    ) {
      return 'attest';
    }
    if (typeof e.message === 'string') {
      if (looksLikeMetaBootstrap(e.message) || /TRANSPORT_BOOTSTRAP|OPAQUE_WRAP/i.test(e.message)) {
        return 'meta';
      }
      if (
        /attest|keystore|KMCERO_BOOTSTRAP_HMAC|device-pass|x-dp|PoP/i.test(e.message) ||
        e.action === 'checkClockAndReattest'
      ) {
        return 'attest';
      }
    }
    if (e.code === 'FORBIDDEN_EMPTY' || e.code === 'BAD_REQUEST_EMPTY' || e.code === 'NOT_FOUND_EMPTY') {
      // 403/400 vacío: UA/PoP/AppBuild; 404 vacío tras meta suele ser slot rotado (challenge).
      return e.code === 'NOT_FOUND_EMPTY' ? 'challenge' : 'attest';
    }
    cur = e.cause;
  }
  return 'challenge';
}

function captchaLoadHttpStatus(err: unknown): number | null {
  let cur: unknown = err;
  const seen = new Set<unknown>();
  while (cur && typeof cur === 'object' && !seen.has(cur)) {
    seen.add(cur);
    const e = cur as { httpStatus?: number; cause?: unknown };
    if (typeof e.httpStatus === 'number' && Number.isFinite(e.httpStatus)) return e.httpStatus;
    cur = e.cause;
  }
  return null;
}

/** Presencia de claves (solo booleanos; nunca valores). */
export function captchaLoadKeyPresence(): {
  transportKey: boolean;
  opaqueSalt: boolean;
  bootstrapHmac: boolean;
} {
  return {
    transportKey: hasTransportBootstrapKeyFromEnv(),
    opaqueSalt: hasOpaqueWrapSaltFromEnv(),
    bootstrapHmac: hasNativeBootstrapHmacConfigured(),
  };
}

/**
 * Flags de runtime seguros para Alert (sin secretos): origen PoP presente, canal,
 * versionCode, modo PoP t=4 / camino attest intentado, y huellas cortas de enroll.
 */
export function captchaLoadRuntimeFlags(): {
  popOriginPresent: boolean;
  channel: string;
  versionCode: number;
  popT4: boolean | null;
  attestMode: 'app-key' | 'app-hmac' | null;
  packageIdSuffix: string | null;
  certShaPrefix: string | null;
  httpStep: 'challenge' | 'register' | 'renew' | null;
  pathSlug: string | null;
  attestationChainLen: number | null;
  bodyBytes: number | null;
} {
  const attest = getAttestDiagFlags();
  return {
    popOriginPresent: Boolean((POP_ORIGIN || '').trim()),
    channel: (APP_CHANNEL || '').trim() || 'direct',
    versionCode: APP_VERSION_CODE,
    popT4: attest.popT4,
    attestMode: attest.attestMode,
    packageIdSuffix: attest.packageIdSuffix,
    certShaPrefix: attest.certShaPrefix,
    httpStep: attest.httpStep,
    pathSlug: attest.pathSlug,
    attestationChainLen: attest.attestationChainLen,
    bodyBytes: attest.bodyBytes,
  };
}

function captchaLoadStepOf(err: unknown): 'attest' | 'challenge' | null {
  let cur: unknown = err;
  const seen = new Set<unknown>();
  while (cur && typeof cur === 'object' && !seen.has(cur)) {
    seen.add(cur);
    const e = cur as { captchaLoadStep?: unknown; cause?: unknown };
    if (e.captchaLoadStep === 'attest' || e.captchaLoadStep === 'challenge') {
      return e.captchaLoadStep;
    }
    cur = e.cause;
  }
  return null;
}

/** Recorte seguro del mensaje de servidor para Alert (sin JWT/email ni cuerpos largos). */
function captchaLoadMsgSnippet(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  const raw = typeof err.message === 'string' ? err.message.trim() : '';
  if (!raw || /^HTTP \d+$/i.test(raw)) return null;
  const scrubbed = raw
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, '[jwt]')
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!scrubbed) return null;
  return scrubbed.length > 80 ? `${scrubbed.slice(0, 77)}...` : scrubbed;
}

export type FormatCaptchaLoadFailedAlertOpts = {
  /** `GET captcha?purpose=` enviado (login/register usan `login`). */
  purpose?: string;
};

/**
 * Cuerpo del Alert al fallar la carga del captcha en release:
 * `captcha_load_failed` + mensaje mapeado + fase/status/código + purpose/snippet + flags de claves.
 */
export function formatCaptchaLoadFailedAlert(
  err: unknown,
  opts: FormatCaptchaLoadFailedAlertOpts = {},
): string {
  const base = t('captcha_load_failed');
  const mapped = userErrorMessage(err, 'captcha_load_failed');
  const diag = captchaLoadDiagCode(err);
  const phase = captchaLoadFailurePhase(err);
  const status = captchaLoadHttpStatus(err);
  const keys = captchaLoadKeyPresence();
  const runtime = captchaLoadRuntimeFlags();
  const step = captchaLoadStepOf(err);
  const apiCode =
    err instanceof ApiError && typeof err.code === 'string' && err.code ? err.code : null;
  const serverCode =
    err instanceof ApiError && typeof err.serverCode === 'string' && err.serverCode
      ? err.serverCode
      : null;
  const snippet = captchaLoadMsgSnippet(err);
  const purpose =
    typeof opts.purpose === 'string' && opts.purpose.trim() ? opts.purpose.trim() : null;

  const lines = [base];
  if (mapped && mapped !== base) lines.push(mapped);
  if (diag && !lines.join('\n').includes(diag)) lines.push(diag);

  const codePart = diag ?? apiCode ?? 'UNKNOWN';
  const purposePart = purpose ? ` purpose=${purpose}` : '';
  const serverPart = serverCode && serverCode !== codePart ? ` server=${serverCode}` : '';
  const stepPart = step ? ` step=${step}` : '';
  lines.push(
    `phase=${phase} status=${status ?? '-'} code=${codePart}${purposePart}${serverPart}${stepPart}`,
  );
  if (snippet) lines.push(`msg=${snippet}`);
  else if (status === 400 && (apiCode === 'BAD_REQUEST_EMPTY' || apiCode === 'UNKNOWN')) {
    lines.push('body=empty');
  }
  lines.push(
    `keys transport=${keys.transportKey ? 1 : 0} salt=${keys.opaqueSalt ? 1 : 0} hmac=${keys.bootstrapHmac ? 1 : 0}`,
  );
  const popT4Flag = runtime.popT4 === null ? '-' : runtime.popT4 ? '1' : '0';
  const modeFlag = runtime.attestMode === 'app-key' ? 't4' : runtime.attestMode === 'app-hmac' ? 'hmac' : '-';
  lines.push(
    `env popOrigin=${runtime.popOriginPresent ? 1 : 0} channel=${runtime.channel} vc=${runtime.versionCode} popT4=${popT4Flag} mode=${modeFlag}`,
  );
  // Huellas de enroll (sin secretos): sufijo package, prefijo cert, paso HTTP, slug de slot.
  const pkg = runtime.packageIdSuffix?.trim() || '-';
  const cert = runtime.certShaPrefix?.trim() || '-';
  const http = runtime.httpStep ?? '-';
  const slug = runtime.pathSlug?.trim() || '-';
  const chain =
    runtime.attestationChainLen === null || runtime.attestationChainLen === undefined
      ? '-'
      : String(runtime.attestationChainLen);
  const bodyB =
    runtime.bodyBytes === null || runtime.bodyBytes === undefined ? '-' : String(runtime.bodyBytes);
  lines.push(`enroll pkg=${pkg} cert=${cert} http=${http} path=${slug} chain=${chain} body=${bodyB}`);
  return lines.join('\n');
}

/**
 * Texto para mostrar al usuario ante cualquier error. Nunca devuelve stacks ni secretos:
 * textos i18n, mensajes `userFacing`, y en fallos de dispositivo/meta un código corto.
 * Sin sufijos `[code/status]` de modo desarrollo en la UI.
 */
export function userErrorMessage(err: unknown, fallbackKey: I18nKey = 'error_generic'): string {
  if (!(err instanceof ApiError)) {
    if (isMetaLikeError(err)) {
      const code = captchaLoadDiagCode(err);
      const base = t('error_meta_bootstrap');
      return code && !base.includes(code) ? `${base} [${code}]` : base;
    }
    if (err instanceof Error && looksLikeNativeBuildRequired(err.message)) {
      return t('error_native_build_required');
    }
    return t(fallbackKey);
  }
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
    case 'BAD_REQUEST_EMPTY':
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
