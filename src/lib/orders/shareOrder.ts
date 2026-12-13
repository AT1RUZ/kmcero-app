/**
 * Comprobante de pedido: compartir (Share nativo) e imprimir / PDF.
 * QR de recogida: compartir/guardar PNG (expo-sharing / media-library).
 *
 * P7.2 / C13 + contrato backend (apk-buyer-qr-orderNumber):
 * - Share recibo: `Share` de React Native (texto del comprobante).
 * - Print / PDF: `expo-print` HTML → PDF (`printToFileAsync`) + `expo-sharing` en nativo;
 *   en web: diálogo de impresión (`window.print` / `Print.printAsync`).
 * - QR de recogida: texto plano = `orderNumber` (paridad web). `pickupPin` es UI aparte.
 * - Historial TM del detalle web no está en el selection set de `orders.ts` → gap documentado.
 */

import { Platform, Share } from 'react-native';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Print from 'expo-print';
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** HTML del comprobante (tabla tipo autotable) para expo-print / window.print. */
export function buildOrderReceiptHtml(
  order: BuyerOrder,
  labels: OrderShareLabels = defaultOrderShareLabels(),
): string {
  const orderTitle = escapeHtml(t('order_number', { order: order.orderNumber }));
  const metaRows: Array<[string, string]> = [
    [labels.status, orderStatusLabel(order.status)],
    [labels.payment, paymentStatusLabel(order.paymentStatus)],
  ];
  const method = methodLabel(order.paymentMethod, labels);
  if (method) metaRows.push([labels.method, method]);
  if (order.subtotal !== null) metaRows.push([labels.subtotal, formatMoney(order.subtotal)]);
  if (order.shippingCost !== null) {
    metaRows.push([labels.shippingCost, formatMoney(order.shippingCost)]);
  }
  if (order.total !== null) metaRows.push([labels.total, formatMoney(order.total)]);
  if (order.createdAt) metaRows.push([labels.date, formatDateTime(order.createdAt)]);
  if (order.paidAt) metaRows.push([labels.paidAt, formatDateTime(order.paidAt)]);
  if (order.cancelledAt) metaRows.push([labels.cancelledAt, formatDateTime(order.cancelledAt)]);
  if (order.cancellationReason) {
    metaRows.push([labels.cancelReason, order.cancellationReason]);
  }

  const metaHtml = metaRows
    .map(
      ([k, v]) =>
        `<tr><td class="k">${escapeHtml(k)}</td><td class="v">${escapeHtml(v)}</td></tr>`,
    )
    .join('');

  let shippingHtml = '';
  const s = order.shipping;
  if (s) {
    const shipLines = [s.name, s.address, [s.city, s.state, s.zip].filter(Boolean).join(', '), s.country, s.phone]
      .map((x) => x?.trim())
      .filter((x): x is string => Boolean(x));
    if (shipLines.length > 0) {
      shippingHtml = `
        <h2>${escapeHtml(labels.shipping)}</h2>
        <p class="ship">${shipLines.map(escapeHtml).join('<br/>')}</p>
      `;
    }
  }

  let itemsHtml = '';
  if (order.items.length > 0) {
    const rows = order.items
      .map((item) => {
        const price =
          item.unitPrice !== null
            ? labels.itemLine(item.quantity, formatMoney(item.unitPrice))
            : `× ${item.quantity}`;
        const pin = item.pickupPin
          ? `<div class="pin">${escapeHtml(labels.pickupPin(String(item.pickupPin)))}</div>`
          : '';
        return `<tr>
          <td>${escapeHtml(item.title)}${pin}</td>
          <td class="qty">${item.quantity}</td>
          <td class="price">${escapeHtml(price)}</td>
        </tr>`;
      })
      .join('');
    itemsHtml = `
      <h2>${escapeHtml(labels.items)}</h2>
      <table class="items">
        <thead>
          <tr><th>${escapeHtml(labels.items)}</th><th>Qty</th><th></th></tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(labels.title)} — ${orderTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111; margin: 24px; font-size: 13px; }
    h1 { font-size: 18px; margin: 0 0 4px; }
    h2 { font-size: 14px; margin: 18px 0 8px; }
    .sub { color: #555; margin-bottom: 16px; }
    table.meta { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
    table.meta td { padding: 4px 0; vertical-align: top; }
    table.meta td.k { width: 38%; color: #555; }
    table.meta td.v { font-weight: 600; }
    table.items { width: 100%; border-collapse: collapse; }
    table.items th, table.items td { border-bottom: 1px solid #ddd; padding: 8px 4px; text-align: left; }
    table.items th { font-size: 11px; text-transform: uppercase; color: #666; }
    table.items .qty { width: 48px; text-align: center; }
    table.items .price { text-align: right; white-space: nowrap; }
    .pin { font-size: 11px; color: #555; margin-top: 2px; }
    .ship { margin: 0; line-height: 1.45; }
    .brand { color: #E85D04; font-weight: 700; letter-spacing: 0.04em; font-size: 12px; margin-bottom: 8px; }
  </style>
</head>
<body>
  <div class="brand">KM CERO</div>
  <h1>${escapeHtml(labels.title)}</h1>
  <p class="sub">${orderTitle}</p>
  <table class="meta">${metaHtml}</table>
  ${shippingHtml}
  ${itemsHtml}
</body>
</html>`;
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

/** `expo-print` está en dependencias → impresión / PDF disponible. */
export function isOrderPrintAvailable(): boolean {
  return true;
}

export type PrintOrderResult =
  | { ok: true; via: 'print' | 'pdf' | 'share' }
  | { ok: false; reason: 'unsupported' | 'failed'; message?: string };

async function printHtmlOnWeb(html: string): Promise<void> {
  if (typeof Print.printAsync === 'function') {
    await Print.printAsync({ html });
    return;
  }
  const g = globalThis as typeof globalThis & {
    window?: Window & typeof globalThis;
    document?: Document;
  };
  const win = g.window;
  const doc = g.document;
  if (!win || !doc) {
    throw new Error('window.print unavailable');
  }
  const frame = doc.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.right = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  doc.body.appendChild(frame);
  const frameDoc = frame.contentDocument ?? frame.contentWindow?.document;
  if (!frameDoc) {
    doc.body.removeChild(frame);
    throw new Error('print iframe unavailable');
  }
  frameDoc.open();
  frameDoc.write(html);
  frameDoc.close();
  frame.contentWindow?.focus();
  frame.contentWindow?.print();
  win.setTimeout(() => {
    if (frame.parentNode) frame.parentNode.removeChild(frame);
  }, 800);
}

/**
 * Imprimir / PDF del comprobante.
 * - Web: diálogo de impresión (`Print.printAsync` / `window.print`).
 * - iOS/Android: HTML → PDF (`printToFileAsync`) y compartir el archivo.
 * - Fallback: Share de texto si falla el path PDF.
 */
export async function printOrderReceipt(
  order: BuyerOrder,
  labels: OrderShareLabels = defaultOrderShareLabels(),
): Promise<PrintOrderResult> {
  if (!isOrderPrintAvailable()) {
    const shared = await shareOrderReceipt(order, labels);
    if (shared.ok) return { ok: true, via: 'share' };
    return { ok: false, reason: 'failed', message: shared.message };
  }

  const html = buildOrderReceiptHtml(order, labels);
  const dialogTitle = t('order_number', { order: order.orderNumber });

  try {
    if (Platform.OS === 'web') {
      await printHtmlOnWeb(html);
      return { ok: true, via: 'print' };
    }

    const file = await Print.printToFileAsync({ html });
    if (file?.uri && (await Sharing.isAvailableAsync())) {
      await Sharing.shareAsync(file.uri, {
        mimeType: 'application/pdf',
        dialogTitle,
        UTI: 'com.adobe.pdf',
      });
      return { ok: true, via: 'pdf' };
    }

    await Print.printAsync({ html });
    return { ok: true, via: 'print' };
  } catch (err) {
    const shared = await shareOrderReceipt(order, labels);
    if (shared.ok) return { ok: true, via: 'share' };
    const messageText = err instanceof Error ? err.message : undefined;
    return { ok: false, reason: 'failed', message: messageText ?? shared.message };
  }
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
