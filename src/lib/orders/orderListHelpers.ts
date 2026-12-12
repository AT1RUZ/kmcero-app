/**
 * Helpers de presentación para la card de listado de pedidos.
 */

import type { BuyerOrder, BuyerOrderItem } from '../../api/orders';
import { isTransfermovilMethod } from '../../api/orders';
import { getLocale, t } from '../../i18n';

export type OrderSellerSummary = {
  name: string;
  initial: string;
  multi: boolean;
};

/** Tiendas únicas desde `product.seller.name` de los ítems. */
export function uniqueOrderSellerNames(items: Pick<BuyerOrderItem, 'sellerName'>[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const name = item.sellerName?.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

/**
 * Resumen TIENDA para la card: primera tienda, o «N tiendas» si hay varias
 * (por sellers en ítems o por `subOrderCount`).
 */
export function orderSellerSummary(
  order: Pick<BuyerOrder, 'items' | 'subOrderCount'>,
): OrderSellerSummary {
  const names = uniqueOrderSellerNames(order.items);
  if (names.length > 1) {
    return {
      name: t('orders_card_stores_count', { count: names.length }),
      initial: String(names.length),
      multi: true,
    };
  }
  if (names.length === 1) {
    const name = names[0]!;
    return {
      name,
      initial: name.charAt(0).toUpperCase(),
      multi: false,
    };
  }
  if (order.subOrderCount > 1) {
    return {
      name: t('orders_card_stores_count', { count: order.subOrderCount }),
      initial: String(order.subOrderCount),
      multi: true,
    };
  }
  return {
    name: t('orders_card_store_unknown'),
    initial: '?',
    multi: false,
  };
}

/** Fecha corta tipo «25 nov 2026» (locale activo). */
export function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  try {
    return new Date(ms).toLocaleDateString(getLocale() === 'en' ? 'en-US' : 'es-ES', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

/**
 * Tiempo relativo corto («Hace 17 d», «Just now»).
 * Umbrales: s < 60 → ahora; < 60m; < 48h; else días.
 */
export function formatRelativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const diffSec = Math.max(0, Math.floor((now - ms) / 1000));
  if (diffSec < 60) return t('relative_just_now');
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return t('relative_minutes_ago', { count: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 48) return t('relative_hours_ago', { count: hours });
  const days = Math.floor(hours / 24);
  return t('relative_days_ago', { count: days });
}

/** «25 nov 2026 · Hace 17 d» */
export function formatOrderListTimestamp(
  iso: string | null | undefined,
  now = Date.now(),
): string {
  const date = formatDateShort(iso);
  const relative = formatRelativeTime(iso, now);
  if (date && relative) return `${date} · ${relative}`;
  return date || relative;
}

/** Etiqueta de método de pago para badge de card. */
export function paymentMethodBadgeLabel(method: string | null | undefined): string | null {
  if (!method) return null;
  if (isTransfermovilMethod(method)) return t('method_transfermovil');
  const m = method.toUpperCase().replace(/[\s_-]/g, '');
  if (m === 'POS' || m.includes('POS') || m.includes('TERMINAL')) {
    return t('method_pos_instore');
  }
  if (m === 'CASH' || m.includes('EFECTIVO') || m === 'CASHONDELIVERY') {
    return t('method_cash');
  }
  if (m.includes('CARD') || m.includes('TARJETA')) {
    return t('method_card');
  }
  return method;
}

/**
 * Nota corta bajo badges de pago (reserva de stock TM o caducidad de pago pendiente).
 */
export function orderPaymentNote(
  order: Pick<BuyerOrder, 'tmAwaitingStockReservation' | 'expiresAt'>,
  opts?: { pendingResume?: boolean; formatExpires?: (iso: string) => string },
): string | null {
  if (order.tmAwaitingStockReservation) {
    return t('order_tm_awaiting_stock');
  }
  if (opts?.pendingResume && order.expiresAt) {
    const formatted = opts.formatExpires?.(order.expiresAt) ?? order.expiresAt;
    return t('order_expires', { date: formatted });
  }
  return null;
}

/** Importe compacto para TOTAL de card (`$51.00`). */
export function formatCardMoney(amount: number | null | undefined): string {
  const n = typeof amount === 'number' && Number.isFinite(amount) ? amount : 0;
  return `$${n.toFixed(2)}`;
}
