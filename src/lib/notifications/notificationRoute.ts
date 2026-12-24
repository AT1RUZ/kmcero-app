/**
 * Navegación desde payload de notificación local (SSE) o remota (Expo Push PROPUESTA).
 */

import { parseDeepLink } from '../linking/deepLinks';
import type { DeepLinkRoute } from '../linking/deepLinks';

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function pickString(...values: unknown[]): string | undefined {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

const ORDER_TYPES = new Set(['ORDER_CREATED', 'ORDER_UPDATED', 'PAYMENT_RECEIVED', 'SHIPPING_UPDATE']);
const SHOP_TYPES = new Set(['STOCK_AVAILABLE', 'LOW_STOCK', 'PROMOTION', 'CART_EXPIRATION']);
const INBOX_TYPES = new Set(['SYSTEM', 'SECURITY_ALERT', 'NEW_MESSAGE', 'PRODUCT_REVIEW']);

function productIdFromLink(link: string): string | undefined {
  const match = link.match(/(?:^|\/)(?:productos?|products?)\/([^/?#]+)/i);
  return match?.[1] ? safeDecode(match[1]) : undefined;
}

function orderIdFromLink(link: string): string | undefined {
  const match = link.match(/(?:^|\/)(?:orders?|pedidos?)\/([^/?#]+)/i);
  return match?.[1] ? safeDecode(match[1]) : undefined;
}

/**
 * Interpreta `data` de expo-notifications / SSE para abrir pedidos, producto o inbox.
 * Acepta campos en raíz o anidados en `data` (payload gateway + content.data).
 */
export function resolveNotificationDataToRoute(
  raw: Record<string, unknown> | null | undefined,
): DeepLinkRoute | null {
  if (!raw) return null;

  const nested = asRecord(raw.data);
  const kind = pickString(raw.kind, nested?.kind)?.toLowerCase();
  const type = pickString(raw.type, nested?.type)?.toUpperCase();
  const latestVersionCode = pickString(raw.latestVersionCode, nested?.latestVersionCode);
  if (
    kind === 'app-update' ||
    kind === 'app_update' ||
    type === 'APP_UPDATE' ||
    (type === 'SYSTEM' && Boolean(latestVersionCode))
  ) {
    return { screen: 'cuenta', params: { section: 'updates' } };
  }

  const link = pickString(raw.link, nested?.link, raw.url, nested?.url);
  const orderId = pickString(raw.orderId, nested?.orderId) ?? (link ? orderIdFromLink(link) : undefined);
  const orderNumber = pickString(raw.orderNumber, nested?.orderNumber);
  if (orderId || orderNumber) {
    return {
      screen: 'pedidos',
      params: {
        ...(orderId ? { orderId } : {}),
        ...(orderNumber ? { highlightOrderNumber: orderNumber } : {}),
      },
    };
  }

  const productId = pickString(raw.productId, nested?.productId) ?? (link ? productIdFromLink(link) : undefined);
  if (productId) return { screen: 'shop', params: { productId } };

  if (link) {
    const lower = link.toLowerCase();
    if (lower.includes('notification')) {
      return { screen: 'cuenta', params: { section: 'notifications' } };
    }
    if (lower.includes('order')) {
      return { screen: 'pedidos' };
    }

    const abs =
      link.startsWith('http') || link.startsWith('kmcero:')
        ? link
        : `https://www.kmcero.cu${link.startsWith('/') ? '' : '/'}${link}`;
    const deep = parseDeepLink(abs);
    if (deep) return deep;
  }

  if (type) {
    if (ORDER_TYPES.has(type)) return { screen: 'pedidos' };
    if (SHOP_TYPES.has(type)) return { screen: 'shop' };
    if (INBOX_TYPES.has(type)) {
      return { screen: 'cuenta', params: { section: 'notifications' } };
    }
  }

  return null;
}

/** Cola en memoria: tap en cold-start / background antes de montar el navigator. */
let pendingRoute: DeepLinkRoute | null = null;
type RouteListener = (route: DeepLinkRoute) => void;
const routeListeners = new Set<RouteListener>();

export function setPendingNotificationRoute(route: DeepLinkRoute | null): void {
  pendingRoute = route;
  if (route) {
    for (const fn of routeListeners) {
      try {
        fn(route);
      } catch {
        // listener no debe tumbar el handler nativo
      }
    }
  }
}

export function consumePendingNotificationRoute(): DeepLinkRoute | null {
  const next = pendingRoute;
  pendingRoute = null;
  return next;
}

/** Suscripción en caliente (App navigator) + drain del pendiente al montar. */
export function subscribeNotificationRoutes(listener: RouteListener): () => void {
  routeListeners.add(listener);
  if (pendingRoute) {
    try {
      listener(pendingRoute);
    } catch {
      // ignore
    }
  }
  return () => {
    routeListeners.delete(listener);
  };
}
