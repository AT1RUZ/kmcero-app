/**
 * Mapeo de errores GraphQL y HTTP (sección 2.7 de
 * app-oficial-expo/01-inventario-api-rest-graphql.md) a una clase de error
 * con código y acción recomendada.
 */

import type { GraphqlErrorItem } from './graphql';

export type ApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_BANNED'
  | 'CLIENT_OUT_OF_SYNC'
  | 'BAD_USER_INPUT'
  | 'CAPTCHA_WRONG'
  | 'CAPTCHA_REGENERATE'
  | 'REGISTRATION_DISABLED'
  /** HTTP 403 con cuerpo vacío (UA bloqueado, IP baneada o PoP inválido). */
  | 'FORBIDDEN_EMPTY'
  /**
   * HTTP 400 con cuerpo vacío (middleware / AppBuild / PoP opaco; el GET captcha
   * documentado no lista 400 — suele ser capa previa a la ruta).
   */
  | 'BAD_REQUEST_EMPTY'
  /** HTTP 404 con cuerpo vacío (slot de alias vencido / ruta canónica con rotación). */
  | 'NOT_FOUND_EMPTY'
  | 'RATE_LIMITED'
  /** HTTP 503 de mantenimiento. */
  | 'SERVICE_UNAVAILABLE'
  /** HTTP 503 de client/pay con `needsTmRegister: true`. */
  | 'TM_REGISTER_PENDING'
  /** Falta `x-cs` o está vencido: hay que renovarlo con captcha (02 §3.5 punto 2). */
  | 'HUMAN_PASS_REQUIRED'
  /** POST pay sin respuesta legible (timeout/red): el pedido pudo crearse; no repetir a ciegas. */
  | 'PAY_OUTCOME_UNKNOWN'
  /** Error de red o tiempo de espera agotado. */
  | 'NETWORK_ERROR'
  /** Stock insuficiente / agotado (BAD_USER_INPUT o código REST/GQL). */
  | 'OUT_OF_STOCK'
  | 'UNKNOWN';

/** Acción recomendada en Expo para cada error (columna "Acción recomendada"). */
export type RecommendedAction =
  /** Limpiar JWT de SecureStore, (opcional) GET ban-status y redirigir a login. */
  | 'clearSessionAndLogin'
  /** Navegar a la pantalla de verificación + `resendVerificationEmail`. */
  | 'goToEmailVerification'
  /** Cerrar sesión y mostrar pantalla de cuenta suspendida. */
  | 'showBannedScreen'
  /**
   * 1) refrescar meta, 2) si venció x-dp re-atestar, 3) si venció x-cs captcha +
   * humanPassRenew, 4) regenerar `pi` y `cx` frescos.
   */
  | 'refreshMetaAndResync'
  /** Pedir un nuevo captcha SVG (el anterior se consume al primer intento). */
  | 'requestNewCaptcha'
  /** Mensaje informativo y deshabilitar alta en UI. */
  | 'showRegistrationDisabled'
  /** Verificar reloj del teléfono (x-dp-ts), re-atestar dp y revisar APP_POP_ORIGIN. */
  | 'checkClockAndReattest'
  /** Invalidar caché de meta, `GET /api/client/meta` y reintentar UNA vez. */
  | 'refreshMetaAndRetryOnce'
  /** Backoff exponencial respetando `Retry-After`; toast de pausa. */
  | 'backoffAndRetry'
  /** Conservar `orderNumber` y reintentar `client/pay` con `resumeOrderNumber` y `cx` nuevo. */
  | 'retryPayWithResume'
  /** Mostrar estado de mantenimiento. */
  | 'showMaintenance'
  /** Captcha (`GET captcha?purpose=login`) + `humanPassRenew`, sin re-login. */
  | 'renewHumanPass'
  /** Comprobar conectividad y reintentar. */
  | 'checkConnectivity'
  /** Retomar con `pay-session` si hay `orderNumber`; si no, confirmar explícitamente antes de otro POST pay. */
  | 'checkPendingPayBeforeRetry'
  | 'none';

export interface ApiErrorInit {
  code: ApiErrorCode;
  action: RecommendedAction;
  message: string;
  httpStatus?: number;
  /** `Retry-After` en segundos (429). */
  retryAfterSec?: number;
  captchaHint?: 'wrong' | 'regenerate';
  /** Referencia decoy `E_...` (CLIENT_OUT_OF_SYNC). */
  ref?: string;
  needsTmRegister?: boolean;
  orderNumber?: string;
  orderId?: string;
  ban?: { reason?: string; permanent?: boolean; expiresAt?: string };
  cause?: unknown;
  /** `extensions.code` GraphQL tal cual (p. ej. GRAPHQL_VALIDATION_FAILED). */
  serverCode?: string;
  /** `message` escrito por el servidor para el usuario (no técnico): se puede mostrar en UI. */
  userFacing?: boolean;
}

/** Códigos GraphQL cuyo mensaje es técnico (schema/servidor), nunca para el usuario. */
const TECHNICAL_GRAPHQL_CODES = new Set([
  'GRAPHQL_VALIDATION_FAILED',
  'GRAPHQL_PARSE_FAILED',
  'INTERNAL_SERVER_ERROR',
  'PERSISTED_QUERY_NOT_FOUND',
  'OPERATION_RESOLUTION_FAILURE',
]);

const TECHNICAL_MESSAGE_RE =
  /^HTTP \d+$|Cannot query field|Unknown (argument|type)|Syntax Error|Variable "\$|prisma|ECONN|stack|\bat \S+ \(|<html/i;

/** Mensajes / códigos de negocio que indican falta de stock. */
const STOCK_MESSAGE_RE =
  /sin\s+stock|stock\s+insuficiente|insufficient\s+stock|out\s+of\s+stock|no\s+hay\s+(suficiente\s+)?stock|agotad[oa]|sold\s+out/i;

/** ¿El texto del servidor es apto para mostrarse al usuario? */
export function isUserFacingServerMessage(message: string | undefined, serverCode?: string): boolean {
  if (!message || message.length > 240) return false;
  if (serverCode && TECHNICAL_GRAPHQL_CODES.has(serverCode)) return false;
  return !TECHNICAL_MESSAGE_RE.test(message);
}

/** Detecta errores de stock por mensaje o código de negocio. */
export function looksLikeStockError(message?: string, serverCode?: string): boolean {
  if (serverCode === 'OUT_OF_STOCK' || serverCode === 'INSUFFICIENT_STOCK') return true;
  return typeof message === 'string' && STOCK_MESSAGE_RE.test(message);
}

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly action: RecommendedAction;
  readonly httpStatus?: number;
  readonly retryAfterSec?: number;
  readonly captchaHint?: 'wrong' | 'regenerate';
  readonly ref?: string;
  readonly needsTmRegister?: boolean;
  readonly orderNumber?: string;
  readonly orderId?: string;
  readonly ban?: { reason?: string; permanent?: boolean; expiresAt?: string };
  readonly cause?: unknown;
  readonly serverCode?: string;
  readonly userFacing: boolean;

  constructor(init: ApiErrorInit) {
    super(init.message);
    this.name = 'ApiError';
    this.code = init.code;
    this.action = init.action;
    this.httpStatus = init.httpStatus;
    this.retryAfterSec = init.retryAfterSec;
    this.captchaHint = init.captchaHint;
    this.ref = init.ref;
    this.needsTmRegister = init.needsTmRegister;
    this.orderNumber = init.orderNumber;
    this.orderId = init.orderId;
    this.ban = init.ban;
    this.cause = init.cause;
    this.serverCode = init.serverCode;
    this.userFacing = init.userFacing === true;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/** Mensaje de FORBIDDEN cuando el correo no está verificado (2.7). */
export const EMAIL_NOT_VERIFIED_MESSAGE = 'Debes verificar tu correo electrónico antes de continuar.';

/** Tabla código -> acción recomendada. */
export const ERROR_ACTIONS: Record<ApiErrorCode, RecommendedAction> = {
  UNAUTHENTICATED: 'clearSessionAndLogin',
  FORBIDDEN: 'none',
  EMAIL_NOT_VERIFIED: 'goToEmailVerification',
  ACCOUNT_BANNED: 'showBannedScreen',
  CLIENT_OUT_OF_SYNC: 'refreshMetaAndResync',
  BAD_USER_INPUT: 'none',
  CAPTCHA_WRONG: 'requestNewCaptcha',
  CAPTCHA_REGENERATE: 'requestNewCaptcha',
  REGISTRATION_DISABLED: 'showRegistrationDisabled',
  FORBIDDEN_EMPTY: 'checkClockAndReattest',
  BAD_REQUEST_EMPTY: 'checkClockAndReattest',
  NOT_FOUND_EMPTY: 'refreshMetaAndRetryOnce',
  RATE_LIMITED: 'backoffAndRetry',
  SERVICE_UNAVAILABLE: 'showMaintenance',
  TM_REGISTER_PENDING: 'retryPayWithResume',
  HUMAN_PASS_REQUIRED: 'renewHumanPass',
  PAY_OUTCOME_UNKNOWN: 'checkPendingPayBeforeRetry',
  NETWORK_ERROR: 'checkConnectivity',
  OUT_OF_STOCK: 'none',
  UNKNOWN: 'none',
};

/** Crea un `ApiError` con la acción recomendada por defecto del código. */
export function createApiError(code: ApiErrorCode, message: string, extra: Partial<ApiErrorInit> = {}): ApiError {
  return new ApiError({ ...extra, code, message, action: extra.action ?? ERROR_ACTIONS[code] });
}

export function isApiErrorCode(err: unknown, code: ApiErrorCode): err is ApiError {
  return err instanceof ApiError && err.code === code;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' ? v : undefined;
}

/** Interpreta el header `Retry-After` (segundos) y devuelve segundos, o undefined. */
export function parseRetryAfter(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/** Calcula el backoff exponencial (ms) respetando `Retry-After` si existe. */
export function computeBackoffMs(
  attempt: number,
  retryAfterSec?: number,
  baseMs = 1000,
  maxMs = 30000,
): number {
  if (retryAfterSec !== undefined) return retryAfterSec * 1000;
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, attempt));
}

function make(init: Omit<ApiErrorInit, 'action'> & { action?: RecommendedAction }): ApiError {
  return new ApiError({ ...init, action: init.action ?? ERROR_ACTIONS[init.code] });
}

/** Mapea un error de la respuesta GraphQL (`errors[]`) a `ApiError`. */
export function apiErrorFromGraphql(item: GraphqlErrorItem, httpStatus?: number): ApiError {
  const ext = item.extensions ?? {};
  const code = ext.code;
  const message = item.message;
  const ref = str(ext.ref);
  const serverCode = str(code);
  const userFacing = isUserFacingServerMessage(message, serverCode);

  switch (code) {
    case 'UNAUTHENTICATED':
      return make({
        code: 'UNAUTHENTICATED',
        message,
        httpStatus: httpStatus ?? 401,
        ref,
        serverCode,
        userFacing,
      });
    case 'FORBIDDEN':
      return message === EMAIL_NOT_VERIFIED_MESSAGE
        ? make({ code: 'EMAIL_NOT_VERIFIED', message, httpStatus: httpStatus ?? 403 })
        : make({ code: 'FORBIDDEN', message, httpStatus: httpStatus ?? 403, serverCode, userFacing });
    case 'ACCOUNT_BANNED':
      return make({
        code: 'ACCOUNT_BANNED',
        message,
        httpStatus,
        ban: {
          reason: str(ext.banReason),
          permanent: typeof ext.permanent === 'boolean' ? ext.permanent : undefined,
          expiresAt: str(ext.expiresAt),
        },
      });
    case 'CLIENT_OUT_OF_SYNC':
      return make({ code: 'CLIENT_OUT_OF_SYNC', message, httpStatus, ref });
    case 'REGISTRATION_DISABLED':
      return make({ code: 'REGISTRATION_DISABLED', message, httpStatus });
    case 'OUT_OF_STOCK':
    case 'INSUFFICIENT_STOCK':
      return make({
        code: 'OUT_OF_STOCK',
        message,
        httpStatus,
        serverCode,
        userFacing: true,
      });
    case 'BAD_USER_INPUT': {
      if (ext.captchaHint === 'wrong') {
        return make({ code: 'CAPTCHA_WRONG', message, httpStatus, captchaHint: 'wrong' });
      }
      if (ext.captchaHint === 'regenerate') {
        return make({ code: 'CAPTCHA_REGENERATE', message, httpStatus, captchaHint: 'regenerate' });
      }
      // BAD_USER_INPUT + REGISTRATION_DISABLED (code anidado en extensions o en el mensaje).
      if (ext.reason === 'REGISTRATION_DISABLED' || /REGISTRATION_DISABLED/.test(message)) {
        return make({ code: 'REGISTRATION_DISABLED', message, httpStatus });
      }
      if (looksLikeStockError(message, str(ext.reason))) {
        return make({
          code: 'OUT_OF_STOCK',
          message,
          httpStatus,
          serverCode: str(ext.reason) ?? serverCode,
          userFacing: true,
        });
      }
      return make({ code: 'BAD_USER_INPUT', message, httpStatus, serverCode, userFacing });
    }
    default:
      if (looksLikeStockError(message, serverCode)) {
        return make({
          code: 'OUT_OF_STOCK',
          message,
          httpStatus,
          serverCode,
          userFacing: true,
        });
      }
      return make({ code: 'UNKNOWN', message, httpStatus, serverCode, userFacing });
  }
}

export interface HttpErrorInput {
  status: number;
  /** Cuerpo ya parseado (JSON) o texto; `undefined`/`''` para cuerpo vacío. */
  body?: unknown;
  /** Valor del header `Retry-After`. */
  retryAfter?: string | null;
}

function isEmptyBody(body: unknown): boolean {
  return body === undefined || body === null || body === '' || (isRecord(body) && Object.keys(body).length === 0);
}

/** Mapea una respuesta HTTP no exitosa (REST) a `ApiError`. */
export function apiErrorFromHttp(input: HttpErrorInput): ApiError {
  const { status, body } = input;
  const record = isRecord(body) ? body : undefined;
  const serverMessage = str(record?.error) ?? str(record?.message);
  const message = serverMessage ?? `HTTP ${status}`;
  const code = str(record?.code);
  const ref = str(record?.ref);
  const userFacing = status < 500 && isUserFacingServerMessage(serverMessage);

  // Códigos de error en el cuerpo (p. ej. 403 CLIENT_OUT_OF_SYNC con JSON en claro).
  if (code === 'CLIENT_OUT_OF_SYNC') {
    return make({ code: 'CLIENT_OUT_OF_SYNC', message, httpStatus: status, ref });
  }
  if (code === 'ACCOUNT_BANNED') {
    return make({
      code: 'ACCOUNT_BANNED',
      message,
      httpStatus: status,
      ban: {
        reason: str(record?.banReason) ?? str(record?.reason),
        permanent: typeof record?.permanent === 'boolean' ? record.permanent : undefined,
        expiresAt: str(record?.expiresAt),
      },
    });
  }
  if (code === 'REGISTRATION_DISABLED') {
    return make({ code: 'REGISTRATION_DISABLED', message, httpStatus: status });
  }
  if (code === 'OUT_OF_STOCK' || code === 'INSUFFICIENT_STOCK' || looksLikeStockError(serverMessage, code)) {
    return make({
      code: 'OUT_OF_STOCK',
      message,
      httpStatus: status,
      serverCode: code,
      userFacing: true,
    });
  }

  // captchaHint en 400 (forgot-password, etc.)
  const hint = record?.captchaHint;
  if (hint === 'wrong' || hint === 'regenerate') {
    return make({
      code: hint === 'wrong' ? 'CAPTCHA_WRONG' : 'CAPTCHA_REGENERATE',
      message,
      httpStatus: status,
      captchaHint: hint,
    });
  }

  switch (status) {
    case 401:
      return make({
        code: 'UNAUTHENTICATED',
        message,
        httpStatus: status,
        serverCode: code,
        userFacing,
      });
    case 400:
      if (isEmptyBody(body)) {
        return make({ code: 'BAD_REQUEST_EMPTY', message, httpStatus: status, serverCode: code });
      }
      return make({ code: 'UNKNOWN', message, httpStatus: status, serverCode: code, userFacing });
    case 403:
      if (isEmptyBody(body)) return make({ code: 'FORBIDDEN_EMPTY', message, httpStatus: status });
      return message === EMAIL_NOT_VERIFIED_MESSAGE
        ? make({ code: 'EMAIL_NOT_VERIFIED', message, httpStatus: status })
        : make({ code: 'FORBIDDEN', message, httpStatus: status, userFacing });
    case 404:
      if (isEmptyBody(body)) return make({ code: 'NOT_FOUND_EMPTY', message, httpStatus: status });
      return make({ code: 'UNKNOWN', message, httpStatus: status, serverCode: code, userFacing });
    case 429:
      return make({
        code: 'RATE_LIMITED',
        message,
        httpStatus: status,
        retryAfterSec: parseRetryAfter(input.retryAfter),
      });
    case 503:
      if (record?.needsTmRegister === true) {
        return make({
          code: 'TM_REGISTER_PENDING',
          message,
          httpStatus: status,
          needsTmRegister: true,
          orderNumber: str(record.orderNumber),
          orderId: str(record.orderId),
        });
      }
      return make({ code: 'SERVICE_UNAVAILABLE', message, httpStatus: status });
    default:
      return make({ code: 'UNKNOWN', message, httpStatus: status, serverCode: code, userFacing });
  }
}

/** Atajo: ¿conviene reintentar tras refrescar meta (404 vacío / fuera de sync)? */
export function isMetaRefreshError(err: unknown): boolean {
  return err instanceof ApiError && (err.code === 'NOT_FOUND_EMPTY' || err.code === 'CLIENT_OUT_OF_SYNC');
}
