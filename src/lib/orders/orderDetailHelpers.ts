/**
 * Helpers de presentación del comprobante de detalle (Maytech).
 */

import type { BuyerOrder, BuyerOrderItem } from '../../api/orders';
import { isTransfermovilMethod } from '../../api/orders';
import { t } from '../../i18n';
import { uniqueOrderSellerNames } from './orderListHelpers';

export type OrderStatusTone = 'neutral' | 'success' | 'warning' | 'danger';

export function orderStatusTone(status: string | null | undefined): OrderStatusTone {
  const s = (status ?? '').toUpperCase();
  if (s === 'CANCELLED' || s === 'REFUNDED') return 'danger';
  if (s === 'DELIVERED' || s === 'COMPLETED' || s === 'CONFIRMED' || s === 'READY_FOR_PICKUP') {
    return 'success';
  }
  if (s === 'PENDING' || s === 'PROCESSING' || s === 'SHIPPED') return 'warning';
  return 'neutral';
}

export function paymentStatusTone(
  paymentStatus: string | null | undefined,
  opts?: { paid?: boolean; canResume?: boolean },
): OrderStatusTone {
  if (opts?.paid) return 'success';
  if (opts?.canResume) return 'warning';
  const up = (paymentStatus ?? '').toUpperCase();
  if (up === 'CANCELLED' || up === 'REFUNDED' || up === 'FAILED') return 'danger';
  if (up === 'COMPLETED' || up === 'PAID') return 'success';
  if (up === 'PENDING' || up === 'EXPIRED') return 'warning';
  return 'neutral';
}

export function shortInternalOrderId(id: string): string {
  const trimmed = id.trim();
  if (trimmed.length <= 10) return trimmed.toUpperCase();
  return trimmed.slice(-8).toUpperCase();
}

/** Etiqueta corta Envío / Recogida a partir de `selectedDeliveryMethod`. */
export function orderItemDeliveryChipLabel(method: string | null | undefined): string | null {
  if (!method) return null;
  const up = method.toUpperCase().replace(/[\s_-]/g, '');
  if (up === 'PICKUP' || up.includes('PICKUP') || up.includes('RECOG')) {
    return t('order_receipt_delivery_pickup');
  }
  if (up === 'SHIPPING' || up === 'DELIVERY' || up.includes('SHIP') || up.includes('ENVIO')) {
    return t('order_receipt_delivery_ship');
  }
  return method;
}

export function isPickupDeliveryMethod(method: string | null | undefined): boolean {
  if (!method) return false;
  const up = method.toUpperCase().replace(/[\s_-]/g, '');
  return up === 'PICKUP' || up.includes('PICKUP') || up.includes('RECOG');
}

export function orderPaymentMethodLabel(method: string | null | undefined): string | null {
  if (!method) return null;
  if (isTransfermovilMethod(method)) return t('method_transfermovil');
  const m = method.toUpperCase().replace(/[\s_-]/g, '');
  if (m === 'POS' || m.includes('POS') || m.includes('TERMINAL')) return t('method_pos_instore');
  if (m === 'CASH' || m.includes('EFECTIVO') || m === 'CASHONDELIVERY') return t('method_cash');
  if (m.includes('CARD') || m.includes('TARJETA')) return t('method_card');
  return method;
}

export function orderLineTotal(item: Pick<BuyerOrderItem, 'quantity' | 'unitPrice'>): number | null {
  if (item.unitPrice === null || !Number.isFinite(item.unitPrice)) return null;
  return item.unitPrice * item.quantity;
}

/** Suma de líneas (qty × precio) cuando el API no trae `subtotal`. */
export function orderItemsSubtotal(
  items: Pick<BuyerOrderItem, 'quantity' | 'unitPrice'>[],
): number | null {
  let sum = 0;
  let any = false;
  for (const item of items) {
    const line = orderLineTotal(item);
    if (line === null) continue;
    sum += line;
    any = true;
  }
  return any ? sum : null;
}

export type OrderDisplayTotals = {
  subtotal: number | null;
  shippingCost: number | null;
  total: number | null;
};

/** Totales para la card: API primero; subtotal/total derivados de ítems si faltan. */
export function orderDisplayTotals(
  order: Pick<BuyerOrder, 'subtotal' | 'shippingCost' | 'total' | 'items'>,
): OrderDisplayTotals {
  const itemsSub = orderItemsSubtotal(order.items);
  const subtotal = order.subtotal ?? itemsSub;
  const shippingCost = order.shippingCost;
  let total = order.total;
  if (total === null && subtotal !== null) {
    total = shippingCost !== null ? subtotal + shippingCost : subtotal;
  }
  return { subtotal, shippingCost, total };
}

/** Nota multiproveedor cuando hay varias tiendas o sub-pedidos. */
export function orderMultiSellerNote(
  order: Pick<BuyerOrder, 'items' | 'subOrderCount'>,
): string | null {
  const names = uniqueOrderSellerNames(order.items);
  const count = Math.max(names.length, order.subOrderCount > 1 ? order.subOrderCount : 0);
  if (count > 1) {
    return t('order_receipt_multi_seller', { count });
  }
  return null;
}

/** Métodos de entrega únicos presentes en las líneas. */
export function orderUniqueDeliveryLabels(
  items: Pick<BuyerOrderItem, 'deliveryMethod'>[],
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const label = orderItemDeliveryChipLabel(item.deliveryMethod);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
  }
  return out;
}

/** Mejor aproximación a “última actualización” sin campo `updatedAt` en el API. */
export function orderLastActivityAt(order: BuyerOrder): string | null {
  const candidates = [
    order.cancelledAt,
    order.deliveredAt,
    order.shippedAt,
    order.paidAt,
    order.createdAt,
  ].filter((x): x is string => Boolean(x?.trim()));
  if (candidates.length === 0) return null;
  let best = candidates[0]!;
  let bestMs = Date.parse(best);
  for (let i = 1; i < candidates.length; i += 1) {
    const iso = candidates[i]!;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && (!Number.isFinite(bestMs) || ms > bestMs)) {
      best = iso;
      bestMs = ms;
    }
  }
  return Number.isFinite(bestMs) ? best : null;
}
