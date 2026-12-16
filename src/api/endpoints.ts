/**
 * Catálogo de rutas REST/SSE (secciones 2.2 a 2.5 de
 * app-oficial-expo/01-inventario-api-rest-graphql.md).
 *
 * Con `OPAQUE_ALIAS_ROTATE=on` las rutas marcadas con `rotation` devuelven 404 vacío
 * en su ruta canónica: hay que resolver `/api/client/<paths[po[i]]>` desde `meta`
 * (ver `resolveClientPath`). No se hardcodean slugs.
 */

import { API_BASE_URL } from './config';
import type { ClientMeta } from './types';

export type HttpMethod = 'GET' | 'POST' | 'DELETE';

/** Tipo de autenticación de la ruta. */
export type AuthKind = 'public' | 'bearer' | 'bearerOptional';

/** Cabeceras de seguridad adicionales exigidas por la ruta. */
export type RequiredHeader = 'x-dp' | 'x-cs' | 'pop';

/* ------------------------------------------------------------------ */
/* Rotación de rutas (2.2 meta)                                       */
/* ------------------------------------------------------------------ */

/** CLIENT_PATH_KINDS: el índice es la posición lógica `i` en `meta.po`. */
export const CLIENT_PATH_KINDS = [
  'attestGet', // po[0]
  'attestPost', // po[1]
  'sync', // po[2]
  'pay', // po[3]
  'purchaseIntent', // po[4]
  'humanPassRenew', // po[5]
  'captcha', // po[6]
  'loginRiskProbe', // po[7]
  'meta', // po[8]
  'graphql', // po[9]
] as const;

export type ClientPathKind = (typeof CLIENT_PATH_KINDS)[number];

/** ATTEST_KEY_KINDS: el índice es la posición en `meta.keys`. */
export const ATTEST_KEY_KINDS = [
  'signals', // 0
  'app', // 1
  'webProof', // 2
  'nonce', // 3
  'dp', // 4
  'deviceHint', // 5
  'type', // 6
  'payload', // 7
  'mac', // 8
  'packageId', // 9
  'certSha256', // 10
  'bucket', // 11
] as const;

export type AttestKeyKind = (typeof ATTEST_KEY_KINDS)[number];

/** Resuelve el nombre real de una clave JSON renombrada por `meta.keys`. */
export function resolveAttestKey(meta: ClientMeta, kind: AttestKeyKind): string {
  const idx = ATTEST_KEY_KINDS.indexOf(kind);
  const key = meta.keys[idx];
  if (typeof key !== 'string') {
    throw new Error(`meta.keys[${idx}] (${kind}) no disponible`);
  }
  return key;
}

/**
 * Resuelve la ruta `/api/client/<paths[po[i]]>` desde el objeto `meta`
 * (sin hardcodear slugs). Lanza si `meta` no contiene el índice.
 */
export function resolveClientPath(meta: ClientMeta, kind: ClientPathKind): string {
  const logicalIndex = CLIENT_PATH_KINDS.indexOf(kind);
  const pathIndex = meta.po[logicalIndex];
  const slug = typeof pathIndex === 'number' ? meta.paths[pathIndex] : undefined;
  if (typeof slug !== 'string' || slug.length === 0) {
    throw new Error(`meta.paths[po[${logicalIndex}]] (${kind}) no disponible`);
  }
  return `/api/client/${slug}`;
}

/** Ruta GraphQL: canónica `/api/graphql`, o rotada vía `paths[po[9]]` si hay meta. */
export const GRAPHQL_CANONICAL_PATH = '/api/graphql';

export function resolveGraphqlPath(meta?: ClientMeta | null): string {
  return meta ? resolveClientPath(meta, 'graphql') : GRAPHQL_CANONICAL_PATH;
}

/* ------------------------------------------------------------------ */
/* Catálogo REST                                                      */
/* ------------------------------------------------------------------ */

export interface RestEndpoint {
  method: HttpMethod;
  /** Ruta canónica. Placeholders `:param` se rellenan con `fillPath`. */
  path: string;
  /** Si está presente, la ruta real debe resolverse desde `meta` con rotación activa. */
  rotation?: ClientPathKind;
  auth: AuthKind;
  /** Cabeceras de seguridad adicionales. `pop` solo aplica si `x-dp` es t=4. */
  requires?: readonly RequiredHeader[];
  /** Referencia a la sección de la guía (incl. propuestas cap. 05 §7). */
  section: '2.2' | '2.3' | '2.4' | '2.5' | '7.1-proposal' | '7.2-proposal' | '7.5-proposal';
  /** El body/respuesta viaja cifrado con `w0.` (`{ p }`). */
  encrypted?: boolean;
}

export const REST_ENDPOINTS = {
  /* ---- 2.2 Bootstrap, atestación y step-up ---- */
  meta: { method: 'GET', path: '/api/client/meta', auth: 'public', section: '2.2', encrypted: true },
  attestGet: {
    method: 'GET',
    path: '/api/client/attest',
    rotation: 'attestGet',
    auth: 'public',
    section: '2.2',
  },
  attestPost: {
    method: 'POST',
    path: '/api/client/attest',
    rotation: 'attestPost',
    auth: 'public',
    section: '2.2',
  },
  installationsRotate: {
    method: 'POST',
    path: '/api/client/installations/rotate',
    auth: 'public',
    requires: ['x-dp', 'pop'],
    section: '2.2',
  },
  captcha: {
    method: 'GET',
    path: '/api/captcha',
    rotation: 'captcha',
    auth: 'public',
    section: '2.2',
  },
  humanPassRenew: {
    method: 'POST',
    path: '/api/human-pass/renew',
    rotation: 'humanPassRenew',
    auth: 'bearer',
    requires: ['x-dp', 'pop'],
    section: '2.2',
  },
  purchaseIntent: {
    method: 'POST',
    path: '/api/client/purchase-intent',
    rotation: 'purchaseIntent',
    auth: 'bearer',
    requires: ['x-cs', 'x-dp', 'pop'],
    section: '2.2',
    encrypted: true,
  },
  sync: {
    method: 'GET',
    path: '/api/client/sync',
    rotation: 'sync',
    auth: 'bearer',
    requires: ['x-cs', 'x-dp', 'pop'],
    section: '2.2',
    encrypted: true,
  },
  pay: {
    method: 'POST',
    path: '/api/client/pay',
    rotation: 'pay',
    auth: 'bearer',
    requires: ['x-cs', 'x-dp', 'pop'],
    section: '2.2',
    encrypted: true,
  },
  loginRiskProbe: {
    method: 'POST',
    path: '/api/auth/login-risk-probe',
    rotation: 'loginRiskProbe',
    auth: 'public',
    section: '2.2',
  },

  /* ---- 2.3 Autenticación, estado de cuenta y utilidades ---- */
  authSessionCreate: { method: 'POST', path: '/api/auth/session', auth: 'public', section: '2.3' },
  authSessionDelete: {
    method: 'DELETE',
    path: '/api/auth/session',
    auth: 'bearerOptional',
    section: '2.3',
  },
  authGoogle: {
    method: 'POST',
    path: '/api/auth/google',
    auth: 'public',
    requires: ['x-dp', 'pop'],
    section: '2.3',
  },
  /**
   * PROPUESTA 05 §7.2 — no existe en inventario 01.
   * El cliente solo llama si hay refreshToken en SecureStore.
   */
  authRefresh: {
    method: 'POST',
    path: '/api/auth/refresh',
    auth: 'public',
    requires: ['x-dp', 'pop'],
    section: '7.2-proposal',
  },
  authForgotPassword: { method: 'POST', path: '/api/auth/forgot-password', auth: 'public', section: '2.3' },
  authResetPassword: { method: 'POST', path: '/api/auth/reset-password', auth: 'public', section: '2.3' },
  authBanStatus: { method: 'GET', path: '/api/auth/ban-status', auth: 'bearerOptional', section: '2.3' },
  authAccessBlockStatus: {
    method: 'GET',
    path: '/api/auth/access-block-status',
    auth: 'public',
    section: '2.3',
  },
  authRegistrationStatus: {
    method: 'GET',
    path: '/api/auth/registration-status',
    auth: 'public',
    section: '2.3',
  },
  verifyEmail: { method: 'GET', path: '/api/verify-email', auth: 'public', section: '2.3' },
  /**
   * Formulario de contacto SMTP (footer web / Soporte APK).
   * Ruta canónica fija — no está en alias V2 opacos.
   */
  contact: {
    method: 'POST',
    path: '/api/contact',
    auth: 'public',
    requires: ['x-dp'],
    section: '2.3',
  },

  /* ---- 2.4 Pagos, imágenes, anuncios, FUC, despachador y salud ---- */
  transfermovilStatus: {
    method: 'GET',
    path: '/api/transfermovil/status',
    auth: 'bearer',
    section: '2.4',
  },
  transfermovilPaySession: {
    method: 'GET',
    path: '/api/transfermovil/pay-session',
    auth: 'bearer',
    section: '2.4',
  },
  transfermovilOpenApp: {
    method: 'GET',
    path: '/api/transfermovil/open-app',
    auth: 'bearer',
    section: '2.4',
  },
  checkoutLaberinto: { method: 'POST', path: '/api/checkout/laberinto', auth: 'bearer', section: '2.4' },
  laberintoStatus: {
    method: 'GET',
    path: '/api/payments/laberinto/status/:pendingId',
    auth: 'bearer',
    section: '2.4',
  },
  laberintoCancel: {
    method: 'POST',
    path: '/api/payments/laberinto/cancel/:pendingId',
    auth: 'bearer',
    section: '2.4',
  },
  checkout: { method: 'POST', path: '/api/checkout', auth: 'bearer', section: '2.4' },
  uploadImage: { method: 'POST', path: '/api/upload-image', auth: 'bearer', section: '2.4' },
  deleteImage: { method: 'POST', path: '/api/delete-image', auth: 'bearer', section: '2.4' },
  media: { method: 'GET', path: '/api/media/:path', auth: 'public', section: '2.4' },
  announcementsActive: {
    method: 'GET',
    path: '/api/announcements/active',
    auth: 'bearerOptional',
    section: '2.4',
  },
  announcementsAck: {
    method: 'POST',
    path: '/api/announcements/ack',
    auth: 'bearerOptional',
    section: '2.4',
  },
  fucLookup: { method: 'POST', path: '/api/fuc/lookup', auth: 'bearer', section: '2.4' },
  dispatcherOfflineFulfill: {
    method: 'POST',
    path: '/api/dispatcher/offline-fulfill',
    auth: 'bearer',
    section: '2.4',
  },
  buyerAssistantStatus: {
    method: 'GET',
    path: '/api/buyer-assistant/status',
    auth: 'public',
    section: '2.4',
  },
  buyerAssistantChat: {
    method: 'POST',
    path: '/api/buyer-assistant/chat',
    auth: 'public',
    section: '2.4',
  },
  logClientError: { method: 'POST', path: '/api/log-client-error', auth: 'public', section: '2.4' },
  healthLive: { method: 'GET', path: '/api/health/live', auth: 'public', section: '2.4' },
  health: { method: 'GET', path: '/api/health', auth: 'bearer', section: '2.4' },

  /* ---- 2.5 SSE (cupet-push-gateway) ---- */
  notificationsHealth: {
    method: 'GET',
    path: '/api/notifications/health',
    auth: 'public',
    section: '2.5',
  },
  notificationsStream: {
    method: 'GET',
    path: '/api/notifications/stream',
    auth: 'bearer',
    section: '2.5',
  },
  notificationsAck: {
    method: 'POST',
    path: '/api/notifications/ack',
    auth: 'bearer',
    section: '2.5',
  },
  /**
   * PROPUESTA 05 §7.5 — registro de Expo Push / FCM.
   * Solo se llama si el registro push está habilitado (por defecto; se apaga con
   * `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=false|0|off`).
   */
  notificationsPushToken: {
    method: 'POST',
    path: '/api/notifications/push-token',
    auth: 'bearer',
    requires: ['x-dp', 'pop'],
    section: '7.5-proposal',
  },
  notificationsPushTokenDelete: {
    method: 'DELETE',
    path: '/api/notifications/push-token',
    auth: 'bearer',
    requires: ['x-dp', 'pop'],
    section: '7.5-proposal',
  },
  /**
   * PROPUESTA 05 §7.1 — force-update. Fail-open en cliente si 404.
   */
  appVersion: {
    method: 'GET',
    path: '/api/app/version',
    auth: 'public',
    section: '7.1-proposal',
  },
} as const satisfies Record<string, RestEndpoint>;

export type RestEndpointKey = keyof typeof REST_ENDPOINTS;

/** Número de endpoints REST/SSE catalogados (sin contar `POST /api/graphql`). */
export const REST_ENDPOINT_COUNT = Object.keys(REST_ENDPOINTS).length;

/* ------------------------------------------------------------------ */
/* Helpers de construcción de rutas / URLs                            */
/* ------------------------------------------------------------------ */

/** Rellena placeholders `:param` codificando cada valor. */
export function fillPath(template: string, params: Record<string, string>): string {
  return template.replace(/:([A-Za-z]+)/g, (_m, name: string) => {
    const value = params[name];
    if (value === undefined) throw new Error(`Falta el parámetro de ruta :${name}`);
    return encodeURIComponent(value);
  });
}

/** Ruta de un recurso multimedia: `/api/media/products/abc.jpg` (conserva `/`). */
export function mediaPath(path: string): string {
  const clean = path.replace(/^\/+/, '');
  return `/api/media/${clean.split('/').map(encodeURIComponent).join('/')}`;
}

/**
 * Devuelve la ruta real del endpoint: si tiene `rotation` y se pasa `meta`,
 * resuelve el slug desde meta; si no, la ruta canónica (que con rotación activa dará 404).
 * `meta` y `graphql` se consumen siempre por su ruta canónica salvo graphql rotado.
 */
export function resolveEndpointPath(
  key: RestEndpointKey,
  opts: { meta?: ClientMeta | null; params?: Record<string, string> } = {},
): string {
  const def: RestEndpoint = REST_ENDPOINTS[key];
  let path: string = def.path;
  if (def.rotation && opts.meta) path = resolveClientPath(opts.meta, def.rotation);
  if (opts.params) path = fillPath(path, opts.params);
  return path;
}

export type QueryParams = Record<string, string | number | boolean | undefined | null>;

/** Construye una URL absoluta con query opcional. */
export function buildUrl(path: string, query?: QueryParams, baseUrl: string = API_BASE_URL): string {
  const qs = query
    ? Object.entries(query)
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
        .join('&')
    : '';
  return `${baseUrl}${path}${qs ? `?${qs}` : ''}`;
}

/** Query de captcha: `?purpose=login`. */
export function captchaQuery(purpose: string = 'login'): QueryParams {
  return { purpose };
}

/** Query de `transfermovil/status`. */
export function transfermovilStatusQuery(externalId: string): QueryParams {
  return { externalId };
}

/** Query de `transfermovil/pay-session` y `open-app`. */
export function orderNumberQuery(orderNumber: string): QueryParams {
  return { orderNumber };
}

/** Query de `notifications/stream` (el JWT también puede ir en `Authorization`). */
export function notificationsStreamQuery(opts: { token?: string; since?: number } = {}): QueryParams {
  return { token: opts.token, since: opts.since };
}
