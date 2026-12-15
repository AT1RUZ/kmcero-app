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

/**
 * Interpreta `data` de expo-notifications / SSE para abrir pedidos, producto o inbox.
 * Acepta campos en raíz o anidados en `data` (payload gateway + content.data).
 */
export function resolveNotificationDataToRoute(
  raw: Record<string, unknown> | null | undefined,
): DeepLinkRoute | null {
  if (!raw) return null;

  const nested = asRecord(raw.data);
  if (pickString(raw.kind, nested?.kind) === 'app-update') {
    return { screen: 'cuenta', params: { section: 'settings' } };
  }
  const productId = pickString(raw.productId, nested?.productId);
  if (productId) return { screen: 'shop', params: { productId } };
  const orderId = pickString(raw.orderId, nested?.orderId);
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

  const link = pickString(raw.link, nested?.link, raw.url, nested?.url);
  if (link) {
    const lower = link.toLowerCase();
    if (lower.includes('notification')) {
      return { screen: 'cuenta', params: { section: 'notifications' } };
    }

    // Extraer productId sin depender de Linking.parse (más fiable en tests / links absolutos).
    const productMatch = link.match(/(?:^|\/)product(?:o)?\/([^/?#]+)/i);
    if (productMatch?.[1]) {
      return { screen: 'shop', params: { productId: decodeURIComponent(productMatch[1]) } };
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
