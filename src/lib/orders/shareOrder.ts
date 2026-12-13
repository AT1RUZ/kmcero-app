/**
 * Comprobante de pedido: compartir (Share nativo) e imprimir.
 * QR de recogida: compartir/guardar PNG (expo-sharing / media-library).
 *
 * P7.2 / C13 + contrato backend (apk-buyer-qr-orderNumber):
 * - Share recibo: `Share` de React Native (texto del comprobante).
 * - Print PDF: `expo-print` **no** está en `package.json` → no hay PDF nativo;
 *   `printOrderReceipt` cae a Share (mismo path que “compartir / imprimir vía SO”).
 * - QR de recogida: texto plano = `orderNumber` (paridad web). `pickupPin` es UI aparte.
 * - Historial TM del detalle web no está en el selection set de `orders.ts` → gap documentado.
 */

import { Platform, Share } from 'react-native';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Sharing from 'expo-sharing';
import { EncodingType, File, Paths } from 'expo-file-system';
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

/** Normaliza PIN de ítem (solo texto UI; **no** es el payload del QR). */
export function normalizePickupPin(pin: string | number | null | undefined): string | null {
  if (typeof pin === 'number' && Number.isFinite(pin)) {
    const s = String(Math.trunc(pin));
    return s.length > 0 ? s : null;
  }
  const v = typeof pin === 'string' ? pin.trim() : '';
  return v.length > 0 ? v : null;
}

/**
 * Payload del QR de recogida para el despachador = `orderNumber` (texto plano).
 * Fallback corto del `id` solo si faltara el campo (paridad web).
 */
export function orderPickupQrPayload(
  order: Pick<BuyerOrder, 'id' | 'orderNumber'>,
): string {
  const n = typeof order.orderNumber === 'string' ? order.orderNumber.trim() : '';
  if (n.length > 0) return n;
  return order.id.slice(-8).toUpperCase();
}

/** Hay recogida en tienda (gate del bloque QR; no requiere `pickupPin`). */
export function orderHasStorePickup(order: Pick<BuyerOrder, 'items'>): boolean {
  return order.items.some((item) => (item.deliveryMethod ?? '').toUpperCase() === 'PICKUP');
}

export type OrderPickupPinEntry = {
  pin: string;
  expiresAt: string | null;
  label: string | null;
};

/** PINs de recogida únicos del pedido (ítems), listos para UI aparte del QR. */
export function collectOrderPickupPins(order: Pick<BuyerOrder, 'items'>): OrderPickupPinEntry[] {
  const seen = new Set<string>();
  const out: OrderPickupPinEntry[] = [];
  for (const item of order.items) {
    const pin = normalizePickupPin(item.pickupPin);
    if (!pin || seen.has(pin)) continue;
    seen.add(pin);
    out.push({
      pin,
      expiresAt: item.pickupPinExpiresAt,
      label: item.pickupPinExpirationLabel,
    });
  }
  return out;
}

/** Primer PIN de recogida del pedido (ítems / dedupe). */
export function firstOrderPickupPin(order: Pick<BuyerOrder, 'items'>): string | null {
  return collectOrderPickupPins(order)[0]?.pin ?? null;
}

/** Gate UI del bloque QR: ítem con `selectedDeliveryMethod === PICKUP` (no PIN). */
export function orderHasPickupQrData(order: Pick<BuyerOrder, 'items'>): boolean {
  return orderHasStorePickup(order);
}

/** Ref SVG de `react-native-qrcode-svg` (`getRef` → Svg con `toDataURL`). */
export type QrSvgRef = {
  toDataURL?: (callback: (data: string) => void, options?: object) => void;
};

/** Extrae PNG base64 (sin prefijo data:) desde el ref del QR. */
export function qrSvgToBase64Png(svg: QrSvgRef | null | undefined): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!svg?.toDataURL) {
      reject(new Error('QR SVG ref unavailable'));
      return;
    }
    try {
      svg.toDataURL((data) => {
        const raw = typeof data === 'string' ? data.trim() : '';
        if (!raw) {
          reject(new Error('QR toDataURL empty'));
          return;
        }
        resolve(stripDataUrlBase64(raw));
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function stripDataUrlBase64(data: string): string {
  const trimmed = data.trim();
  if (trimmed.startsWith('data:')) {
    const comma = trimmed.indexOf(',');
    return comma >= 0 ? trimmed.slice(comma + 1) : trimmed;
  }
  return trimmed;
}

function safeQrFileSlug(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return cleaned || 'order';
}

/** Escribe el PNG del QR en caché local; retorna `file://` URI. */
export async function writePickupQrPngToCache(
  base64Png: string,
  slug: string,
): Promise<string> {
  const file = new File(Paths.cache, `kmcero-pickup-qr-${safeQrFileSlug(slug)}.png`);
  file.create({ overwrite: true });
  await file.write(stripDataUrlBase64(base64Png), { encoding: EncodingType.Base64 });
  return file.uri;
}

export type PickupQrImageResult =
  | { ok: true }
  | { ok: false; reason: 'unavailable' | 'permission_denied' | 'failed'; message?: string };

/**
 * Comparte el PNG del QR (distinto del comprobante de texto).
 * El mensaje usa el `orderNumber` (payload del QR), no el PIN.
 */
export async function sharePickupQrImage(opts: {
  base64Png: string;
  /** Payload del QR / número de pedido. */
  orderNumber: string;
}): Promise<ShareOrderResult> {
  try {
    const uri = await writePickupQrPngToCache(opts.base64Png, opts.orderNumber);
    const message = t('order_qr_share_message', { order: opts.orderNumber });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: message,
        UTI: 'public.png',
      });
      return { ok: true, dismissed: false };
    }

    const result = await Share.share(
      Platform.OS === 'ios'
        ? { url: uri, message, title: message }
        : { message: `${message}\n${uri}`, title: message },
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

/** Guarda el PNG del QR en la galería (pide permiso write-only). */
export async function savePickupQrImageToGallery(opts: {
  base64Png: string;
  orderNumber: string;
}): Promise<PickupQrImageResult> {
  try {
    const uri = await writePickupQrPngToCache(opts.base64Png, opts.orderNumber);
    const perm = await requestPermissionsAsync(true);
    if (!perm.granted) {
      return { ok: false, reason: 'permission_denied' };
    }
    await Asset.create(uri);
    return { ok: true };
  } catch (err) {
    const messageText = err instanceof Error ? err.message : undefined;
    return { ok: false, reason: 'failed', message: messageText };
  }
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

/** Ref SVG de `react-native-qrcode-svg` (`getRef` → Svg con `toDataURL`). */
export type QrSvgRef = {
  toDataURL?: (callback: (data: string) => void, options?: object) => void;
};

/** Extrae PNG base64 (sin prefijo data:) desde el ref del QR. */
export function qrSvgToBase64Png(svg: QrSvgRef | null | undefined): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!svg?.toDataURL) {
      reject(new Error('QR SVG ref unavailable'));
      return;
    }
    try {
      svg.toDataURL((data) => {
        const raw = typeof data === 'string' ? data.trim() : '';
        if (!raw) {
          reject(new Error('QR toDataURL empty'));
          return;
        }
        resolve(stripDataUrlBase64(raw));
      });
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export function stripDataUrlBase64(data: string): string {
  const trimmed = data.trim();
  if (trimmed.startsWith('data:')) {
    const comma = trimmed.indexOf(',');
    return comma >= 0 ? trimmed.slice(comma + 1) : trimmed;
  }
  return trimmed;
}

function safeQrFileSlug(pin: string): string {
  const cleaned = pin.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return cleaned || 'pin';
}

/** Escribe el PNG del QR en caché local; retorna `file://` URI. */
export async function writePickupQrPngToCache(base64Png: string, pin: string): Promise<string> {
  const file = new File(Paths.cache, `kmcero-pickup-qr-${safeQrFileSlug(pin)}.png`);
  file.create({ overwrite: true });
  await file.write(stripDataUrlBase64(base64Png), { encoding: EncodingType.Base64 });
  return file.uri;
}

export type PickupQrImageResult =
  | { ok: true }
  | { ok: false; reason: 'unavailable' | 'permission_denied' | 'failed'; message?: string };

/**
 * Comparte el PNG del QR (distinto del comprobante de texto).
 * Incluye el PIN en el título/mensaje del sheet cuando el SO lo permite.
 */
export async function sharePickupQrImage(opts: {
  base64Png: string;
  pin: string;
  orderNumber?: string | null;
}): Promise<ShareOrderResult> {
  try {
    const uri = await writePickupQrPngToCache(opts.base64Png, opts.pin);
    const message = opts.orderNumber
      ? t('order_qr_share_message_with_order', { pin: opts.pin, order: opts.orderNumber })
      : t('order_qr_share_message', { pin: opts.pin });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        dialogTitle: message,
        UTI: 'public.png',
      });
      return { ok: true, dismissed: false };
    }

    const result = await Share.share(
      Platform.OS === 'ios'
        ? { url: uri, message, title: message }
        : { message: `${message}\n${uri}`, title: message },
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

/** Guarda el PNG del QR en la galería (pide permiso write-only). */
export async function savePickupQrImageToGallery(opts: {
  base64Png: string;
  pin: string;
}): Promise<PickupQrImageResult> {
  try {
    const uri = await writePickupQrPngToCache(opts.base64Png, opts.pin);
    const perm = await requestPermissionsAsync(true);
    if (!perm.granted) {
      return { ok: false, reason: 'permission_denied' };
    }
    await Asset.create(uri);
    return { ok: true };
  } catch (err) {
    const messageText = err instanceof Error ? err.message : undefined;
    return { ok: false, reason: 'failed', message: messageText };
  }
}
