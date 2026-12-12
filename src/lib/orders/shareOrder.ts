/**
 * Comprobante de pedido: compartir (Share nativo) e imprimir.
 *
 * P7.2 / C13:
 * - Share: `Share` de React Native (texto del comprobante).
 * - Print PDF: `expo-print` **no** está en `package.json` → no hay PDF nativo;
 *   `printOrderReceipt` cae a Share (mismo path que “compartir / imprimir vía SO”).
 * - QR para el despachador (paridad web): se genera en cliente desde `orderNumber`
 *   (como `OrderQRCode` en la web). No hay campo GraphQL `qrCode`.
 * - PIN de recogida: `items[].pickupPin` (secreto; puede ser null sin PIN en BD).
 * - Historial TM del detalle web no está en el selection set de `orders.ts` → gap documentado.
 */

import { Platform, Share } from 'react-native';
import type { BuyerOrder } from '../../api/orders';
import {
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  paymentStatusLabel,
  t,
} from '../../i18n';

export type OrderShareLabels = {
  title: string;
  status: string;
  payment: string;
  method: string;
  subtotal: string;
  shippingCost: string;
  total: string;
  date: string;
  paidAt: string;
  cancelledAt: string;
  cancelReason: string;
  shipping: string;
  items: string;
  pickupPin: (pin: string) => string;
  itemLine: (qty: number, price: string) => string;
  transfermovil: string;
};

/** Labels por defecto vía i18n (tests pueden pasar overrides). */
export function defaultOrderShareLabels(): OrderShareLabels {
  return {
    title: t('order_share_receipt_title'),
    status: t('order_status'),
    payment: t('order_payment'),
    method: t('order_method'),
    subtotal: t('order_subtotal'),
    shippingCost: t('order_shipping_cost'),
    total: t('order_total'),
    date: t('order_date'),
    paidAt: t('order_paid_at'),
    cancelledAt: t('order_cancelled_at'),
    cancelReason: t('order_cancel_reason_label'),
    shipping: t('order_shipping'),
    items: t('order_items'),
    pickupPin: (pin) => t('order_pickup_pin', { pin }),
    itemLine: (qty, price) => t('order_item_line', { qty, price }),
    transfermovil: t('method_transfermovil'),
  };
}

function methodLabel(method: string | null, labels: OrderShareLabels): string | null {
  if (!method) return null;
  const m = method.toUpperCase().replace(/[\s_-]/g, '');
  if (m === 'TM' || m.includes('TRANSFERMOVIL') || m.includes('TRANSFERMÓVIL')) {
    return labels.transfermovil;
  }
  return method;
}

/** Texto plano del comprobante (Share / portapapeles). */
export function buildOrderReceiptText(
  order: BuyerOrder,
  labels: OrderShareLabels = defaultOrderShareLabels(),
): string {
  const lines: string[] = [
    labels.title,
    t('order_number', { order: order.orderNumber }),
    `${labels.status}: ${orderStatusLabel(order.status)}`,
    `${labels.payment}: ${paymentStatusLabel(order.paymentStatus)}`,
  ];

  const method = methodLabel(order.paymentMethod, labels);
  if (method) lines.push(`${labels.method}: ${method}`);
  if (order.subtotal !== null) lines.push(`${labels.subtotal}: ${formatMoney(order.subtotal)}`);
  if (order.shippingCost !== null) {
    lines.push(`${labels.shippingCost}: ${formatMoney(order.shippingCost)}`);
  }
  if (order.total !== null) lines.push(`${labels.total}: ${formatMoney(order.total)}`);
  if (order.createdAt) lines.push(`${labels.date}: ${formatDateTime(order.createdAt)}`);
  if (order.paidAt) lines.push(`${labels.paidAt}: ${formatDateTime(order.paidAt)}`);
  if (order.cancelledAt) lines.push(`${labels.cancelledAt}: ${formatDateTime(order.cancelledAt)}`);
  if (order.cancellationReason) {
    lines.push(`${labels.cancelReason}: ${order.cancellationReason}`);
  }

  const s = order.shipping;
  if (s) {
    const shipLines = [s.name, s.address, [s.city, s.state, s.zip].filter(Boolean).join(', '), s.country, s.phone]
      .map((x) => x?.trim())
      .filter((x): x is string => Boolean(x));
    if (shipLines.length > 0) {
      lines.push('', labels.shipping, ...shipLines);
    }
  }

  if (order.items.length > 0) {
    lines.push('', labels.items);
    for (const item of order.items) {
      const price =
        item.unitPrice !== null ? labels.itemLine(item.quantity, formatMoney(item.unitPrice)) : `× ${item.quantity}`;
      lines.push(`• ${item.title} — ${price}`);
      if (item.pickupPin) lines.push(`  ${labels.pickupPin(item.pickupPin)}`);
    }
  }

  return lines.join('\n');
}

export type ShareOrderResult =
  | { ok: true; dismissed: boolean }
  | { ok: false; reason: 'unavailable' | 'failed'; message?: string };

/** Comparte el comprobante con el sheet nativo del SO. */
export async function shareOrderReceipt(
  order: BuyerOrder,
  labels: OrderShareLabels = defaultOrderShareLabels(),
): Promise<ShareOrderResult> {
  const message = buildOrderReceiptText(order, labels);
  const title = t('order_number', { order: order.orderNumber });
  try {
    const result = await Share.share(
      Platform.OS === 'ios' ? { message, title } : { message, title },
    );
    if (result.action === Share.dismissedAction) {
      return { ok: true, dismissed: true };
    }
    return { ok: true, dismissed: false };
  } catch (err) {
    const messageText = err instanceof Error ? err.message : undefined;
    return { ok: false, reason: 'failed', message: messageText };
  }
}

/**
 * PDF nativo solo si `expo-print` estuviera instalado.
 * Hoy: false → print cae a Share (P7.2 acceptance: share nativo + print donde aplique).
 */
export function isOrderPrintAvailable(): boolean {
  return false;
}

export type PrintOrderResult =
  | { ok: true; via: 'print' | 'share' }
  | { ok: false; reason: 'unsupported' | 'failed'; message?: string };

/**
 * Intenta impresión PDF; si no hay deps, abre el sheet nativo (mismo comprobante).
 */
export async function printOrderReceipt(
  order: BuyerOrder,
  labels: OrderShareLabels = defaultOrderShareLabels(),
): Promise<PrintOrderResult> {
  if (isOrderPrintAvailable()) {
    return { ok: false, reason: 'unsupported' };
  }
  const shared = await shareOrderReceipt(order, labels);
  if (shared.ok) {
    return { ok: true, via: 'share' };
  }
  return { ok: false, reason: 'failed', message: shared.message };
}

/** Valor a codificar en QR desde un PIN de ítem (secreto; opcional). */
export function orderPickupQrValue(pin: string | null | undefined): string | null {
  const v = typeof pin === 'string' ? pin.trim() : '';
  return v.length > 0 ? v : null;
}

/** Primer PIN de recogida del pedido (ítems / dedupe). */
export function firstOrderPickupPin(order: Pick<BuyerOrder, 'items'>): string | null {
  const seen = new Set<string>();
  for (const item of order.items) {
    const pin = orderPickupQrValue(item.pickupPin);
    if (!pin || seen.has(pin)) continue;
    seen.add(pin);
    return pin;
  }
  return null;
}

export function orderHasPickupPin(order: Pick<BuyerOrder, 'items'>): boolean {
  return firstOrderPickupPin(order) !== null;
}

/** @deprecated Usar `orderHasPickupPin`; el QR del despachador es `orderNumber`. */
export function orderHasPickupQrData(order: Pick<BuyerOrder, 'items'>): boolean {
  return orderHasPickupPin(order);
}

function orderHasPickupItems(order: Pick<BuyerOrder, 'items'>): boolean {
  return order.items.some((item) => {
    const m = (item.deliveryMethod ?? '').toUpperCase();
    return m === 'PICKUP';
  });
}

/**
 * QR de identificación para el despachador (paridad web `OrderQRCode`).
 * Codifica `orderNumber`, no el PIN.
 */
export function orderDispatcherQrValue(
  order: Pick<BuyerOrder, 'orderNumber' | 'items'>,
): string | null {
  if (!orderHasPickupItems(order)) return null;
  const n = typeof order.orderNumber === 'string' ? order.orderNumber.trim() : '';
  return n.length > 0 ? n : null;
}
