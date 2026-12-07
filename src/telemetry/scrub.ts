/**
 * Depuración de datos personales antes de enviar a Sentry.
 * Correo, teléfono, carnet (11 dígitos), JWT/tokens y query strings no salen del dispositivo.
 */

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const CARNET_RE = /\b\d{11}\b/g;
const PHONE_RE = /(?:\+?53[\s-]?)?\b[5-7]\d{7}\b/g;

export function scrubText(input: string): string {
  return input
    .replace(JWT_RE, '[jwt]')
    .replace(BEARER_RE, 'Bearer [token]')
    .replace(EMAIL_RE, '[email]')
    .replace(CARNET_RE, '[id]')
    .replace(PHONE_RE, '[phone]');
}

export function stripQuery(url: string): string {
  const i = url.search(/[?#]/);
  return i === -1 ? url : url.slice(0, i);
}

const SENSITIVE_HEADERS = [
  'authorization',
  'cookie',
  'x-cs',
  'x-dp',
  'x-dp-proof',
  'x-dp-ts',
  'x-dp-nonce',
  'x-dp-content-sha256',
];

type Exception = { value?: string };
type Breadcrumb = { message?: string; category?: string; data?: Record<string, unknown> };
export type ScrubbableEvent = {
  user?: unknown;
  message?: string;
  request?: {
    url?: string;
    headers?: Record<string, unknown>;
    data?: unknown;
    cookies?: unknown;
    query_string?: unknown;
  };
  exception?: { values?: Exception[] };
  breadcrumbs?: Breadcrumb[];
  extra?: Record<string, unknown>;
};

export function scrubBreadcrumb<B extends Breadcrumb>(crumb: B): B | null {
  if (crumb.category === 'console') return null;
  if (crumb.message) crumb.message = scrubText(crumb.message);
  if (crumb.data) {
    const data: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(crumb.data)) {
      if (k === 'body' || k === 'request_body' || k === 'response_body') continue;
      data[k] = typeof v === 'string' ? scrubText(k === 'url' ? stripQuery(v) : v) : v;
    }
    crumb.data = data;
  }
  return crumb;
}

export function scrubEvent<E extends ScrubbableEvent>(event: E): E {
  delete event.user;
  delete event.extra;
  if (event.message) event.message = scrubText(event.message);
  if (event.request) {
    const req = event.request;
    delete req.data;
    delete req.cookies;
    delete req.query_string;
    if (req.url) req.url = stripQuery(req.url);
    if (req.headers) {
      for (const key of Object.keys(req.headers)) {
        if (SENSITIVE_HEADERS.includes(key.toLowerCase())) delete req.headers[key];
      }
    }
  }
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map((b) => scrubBreadcrumb(b))
      .filter((b): b is Breadcrumb => b !== null);
  }
  return event;
}
