/**
 * Comprobante de pedido: compartir (Share nativo) e imprimir / PDF.
 * QR de recogida: compartir/guardar PNG (expo-sharing / media-library).
 *
 * P7.2 / C13 + contrato backend (apk-buyer-qr-orderNumber):
 * - Share recibo: `Share` de React Native (texto del comprobante).
 * - Print / PDF: chooser UI (`chooseAction` → sheet Maytech) **antes** de generar PDF;
 *   luego `expo-print` HTML → PDF (`base64: true`). Share sheet solo si eligen Compartir.
 * - Expo Go: la URI bajo `cache/Print/` no es legible por FileSystem; no depender de
 *   File.copy / readAsStringAsync sobre esa URI. Share puede usar la URI Print; save
 *   escribe el base64 vía SAF o cae a `Print.printAsync({ html })`.
 * - Guardar: Android → SAF (+ base64); iOS → UI de impresión HTML (Save as PDF).
 *   Sin auto-share si falla el guardado. Sin Alert.alert.
 * - QR de recogida: texto plano = `orderNumber` (paridad web). `pickupPin` es UI aparte.
 * - Historial TM del detalle web no está en el selection set de `orders.ts` → gap documentado.
 */

import { Platform, Share } from 'react-native';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { EncodingType, File, Paths } from 'expo-file-system';
import {
  EncodingType as LegacyEncodingType,
  StorageAccessFramework,
  copyAsync,
  readAsStringAsync,
} from 'expo-file-system/legacy';
import type { BuyerOrder } from '../../api/orders';
import {
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  paymentStatusLabel,
  t,
} from '../../i18n';
import { diag, diagErrorFields, logError } from '../../telemetry/logger';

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

export type PrintOrderPdfAction = 'save' | 'share' | 'cancel';

export type PrintOrderResult =
  | { ok: true; via: 'print' | 'pdf' | 'share' | 'saved' | 'cancelled' }
  | { ok: false; reason: 'unsupported' | 'failed' | 'permission_denied'; message?: string };

export type PrintOrderOptions = {
  /** Chooser UI (OrderPdfActionSheet / tests). Obligatorio en nativo. */
  chooseAction?: () => Promise<PrintOrderPdfAction>;
};

/** Nombre de archivo amigable para el PDF del comprobante. */
export function orderReceiptPdfFileName(orderNumber: string): string {
  const cleaned = orderNumber.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return `pedido-${cleaned || 'pedido'}.pdf`;
}

export type MaterializeOrderPdfOptions = {
  /**
   * Base64 del PDF (sin prefijo data:) de `Print.printToFileAsync({ base64: true })`.
   * En Expo Go la URI bajo `…/cache/Print/` no es legible por FileSystem; escribir
   * este base64 a *nuestra* caché evita ERR_INVALID_PERMISSION / READ.
   */
  base64?: string | null;
};

/**
 * Materializa el PDF en caché de la app con nombre `pedido-{orderNumber}.pdf`.
 * Orden: base64 de print → File.copy → readAsStringAsync (legacy).
 * En Expo Go, copy/read de la URI Print suelen fallar; el base64 es el camino fiable.
 */
export async function materializeNamedOrderPdf(
  sourceUri: string,
  orderNumber: string,
  options: MaterializeOrderPdfOptions = {},
): Promise<{ uri: string; fileName: string }> {
  const fileName = orderReceiptPdfFileName(orderNumber);
  const dest = new File(Paths.cache, fileName);
  const fromScheme = sourceUri.split(':')[0] ?? 'unknown';
  diag('orders', 'shareOrder.materialize.start', {
    fromScheme,
    fileName,
    hasBase64: Boolean(options.base64),
  });

  if (options.base64) {
    try {
      dest.create({ overwrite: true });
      await dest.write(options.base64, { encoding: EncodingType.Base64 });
      diag('orders', 'shareOrder.materialize.base64WriteOk', {
        len: options.base64.length,
        toScheme: dest.uri.split(':')[0],
      });
      return { uri: dest.uri, fileName };
    } catch (base64WriteErr) {
      diag('orders', 'shareOrder.materialize.base64WriteFail', diagErrorFields(base64WriteErr));
      // Continuar con copy / read — puede funcionar fuera de Expo Go.
    }
  }

  try {
    await new File(sourceUri).copy(dest, { overwrite: true });
    diag('orders', 'shareOrder.materialize.copyOk', { toScheme: dest.uri.split(':')[0] });
    return { uri: dest.uri, fileName };
  } catch (copyErr) {
    diag('orders', 'shareOrder.materialize.copyFail', diagErrorFields(copyErr));
    try {
      dest.create({ overwrite: true });
      const base64 = await readAsStringAsync(sourceUri, {
        encoding: LegacyEncodingType.Base64,
      });
      await dest.write(base64, { encoding: EncodingType.Base64 });
      diag('orders', 'shareOrder.materialize.base64Ok', { len: base64.length });
      return { uri: dest.uri, fileName };
    } catch (fallbackErr) {
      logError(fallbackErr, 'shareOrder.materialize');
      throw fallbackErr instanceof Error ? fallbackErr : new Error(String(fallbackErr));
    }
  }
}

async function shareOrderPdfFile(uri: string, dialogTitle: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('sharing unavailable');
  }
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle,
    UTI: 'com.adobe.pdf',
  });
}

function isUserCancelError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err ?? '');
  return /cancel|dismiss|did not complete|user.?denied|permission.?denied/i.test(message);
}

export type SaveOrderPdfOptions = {
  /** Base64 de `printToFileAsync({ base64: true })` — evita leer la URI Print (Expo Go). */
  base64?: string | null;
  /** HTML del comprobante — fallback `Print.printAsync({ html })` (Save as PDF / sistema). */
  html?: string;
};

/**
 * Guarda el PDF en el dispositivo.
 * - Android: SAF + write base64 (preferido en Expo Go) / copyAsync / read fallback;
 *   si la URI Print no es legible → `Print.printAsync({ html })` (sin auto-share).
 * - iOS: UI nativa de impresión con HTML («Guardar como PDF»).
 * No abre el share sheet (eso solo ocurre tras elegir Compartir en el sheet).
 */
export async function saveOrderPdfFile(
  uri: string,
  fileName: string,
  options: SaveOrderPdfOptions = {},
): Promise<{ ok: true } | { ok: false; reason: 'cancelled' | 'failed'; message?: string }> {
  try {
    if (Platform.OS === 'android') {
      const permissions = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!permissions.granted) {
        diag('orders', 'shareOrder.savePdf.safDenied', {});
        return { ok: false, reason: 'cancelled' };
      }
      const nameWithoutExt = fileName.replace(/\.pdf$/i, '');
      const destUri = await StorageAccessFramework.createFileAsync(
        permissions.directoryUri,
        nameWithoutExt,
        'application/pdf',
      );
      diag('orders', 'shareOrder.savePdf.safCreated', {
        fromScheme: uri.split(':')[0] ?? 'unknown',
        toScheme: destUri.split(':')[0] ?? 'unknown',
        hasBase64: Boolean(options.base64),
      });

      // Expo Go: URI Print no es legible → escribir base64 de printToFileAsync primero.
      if (options.base64) {
        await StorageAccessFramework.writeAsStringAsync(destUri, options.base64, {
          encoding: LegacyEncodingType.Base64,
        });
        diag('orders', 'shareOrder.savePdf.base64Ok', { len: options.base64.length, via: 'print' });
        return { ok: true };
      }

      // Preferir copia binaria file:// → content:// (builds nativos / URI legible).
      try {
        await copyAsync({ from: uri, to: destUri });
        diag('orders', 'shareOrder.savePdf.copyOk', {});
        return { ok: true };
      } catch (copyErr) {
        diag('orders', 'shareOrder.savePdf.copyFail', diagErrorFields(copyErr));
        try {
          const base64 = await readAsStringAsync(uri, { encoding: LegacyEncodingType.Base64 });
          await StorageAccessFramework.writeAsStringAsync(destUri, base64, {
            encoding: LegacyEncodingType.Base64,
          });
          diag('orders', 'shareOrder.savePdf.base64Ok', { len: base64.length, via: 'read' });
          return { ok: true };
        } catch (readErr) {
          diag('orders', 'shareOrder.savePdf.readFail', diagErrorFields(readErr));
          if (options.html) {
            diag('orders', 'shareOrder.savePdf.printHtmlFallback', {});
            await Print.printAsync({ html: options.html });
            return { ok: true };
          }
          throw readErr;
        }
      }
    }

    // iOS / demás: diálogo de impresión («Save as PDF»). HTML evita URI Print ilegible.
    if (options.html) {
      await Print.printAsync({ html: options.html });
    } else {
      await Print.printAsync({ uri });
    }
    return { ok: true };
  } catch (err) {
    if (isUserCancelError(err)) {
      return { ok: false, reason: 'cancelled' };
    }
    // Último recurso Android: UI de impresión del sistema (sin abrir share).
    if (Platform.OS === 'android' && options.html) {
      try {
        diag('orders', 'shareOrder.savePdf.printHtmlFallback', { after: 'outer' });
        await Print.printAsync({ html: options.html });
        return { ok: true };
      } catch (printErr) {
        if (isUserCancelError(printErr)) {
          return { ok: false, reason: 'cancelled' };
        }
        logError(printErr, 'shareOrder.savePdf');
        const messageText = printErr instanceof Error ? printErr.message : undefined;
        return { ok: false, reason: 'failed', message: messageText };
      }
    }
    logError(err, 'shareOrder.savePdf');
    const messageText = err instanceof Error ? err.message : undefined;
    return { ok: false, reason: 'failed', message: messageText };
  }
}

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

type GeneratedOrderPdf = {
  uri: string;
  fileName: string;
  base64?: string;
  html: string;
  /** true si el PDF vive en nuestra caché con nombre amigable. */
  materialized: boolean;
};

/**
 * Genera el PDF del comprobante.
 * Pide `base64: true` a expo-print para no depender de leer la URI Print (Expo Go).
 * Materializar a caché propia es best-effort; si falla, se conserva la URI de print
 * (válida para `Sharing.shareAsync`).
 */
async function generateOrderPdf(
  order: BuyerOrder,
  labels: OrderShareLabels,
): Promise<GeneratedOrderPdf> {
  const html = buildOrderReceiptHtml(order, labels);
  const file = await Print.printToFileAsync({ html, base64: true });
  if (!file?.uri) {
    throw new Error('printToFileAsync returned no uri');
  }
  const fileName = orderReceiptPdfFileName(order.orderNumber);
  const base64 = typeof file.base64 === 'string' && file.base64.length > 0 ? file.base64 : undefined;

  try {
    const named = await materializeNamedOrderPdf(file.uri, order.orderNumber, { base64 });
    return { uri: named.uri, fileName: named.fileName, base64, html, materialized: true };
  } catch (materializeErr) {
    // Expo Go: Print cache URI no es legible — Sharing aún puede usarla; save usa base64/html.
    diag('orders', 'shareOrder.generate.materializeSkip', diagErrorFields(materializeErr));
    return { uri: file.uri, fileName, base64, html, materialized: false };
  }
}

/**
 * Imprimir / PDF del comprobante.
 * - Web: diálogo de impresión (`Print.printAsync` / `window.print`).
 * - iOS/Android: **primero** `chooseAction` (sheet UI); solo después se genera el PDF
 *   y se ejecuta la acción. Nunca abre share sin elegir Compartir. Sin Alert.alert.
 * - Expo Go: no exige leer la URI Print; share usa la URI de print (o la materializada);
 *   save usa base64 → SAF o `Print.printAsync({ html })`.
 */
export async function printOrderReceipt(
  order: BuyerOrder,
  labels: OrderShareLabels = defaultOrderShareLabels(),
  options: PrintOrderOptions = {},
): Promise<PrintOrderResult> {
  if (!isOrderPrintAvailable()) {
    return { ok: false, reason: 'unsupported', message: t('order_share_print_unavailable') };
  }

  if (Platform.OS === 'web') {
    try {
      const html = buildOrderReceiptHtml(order, labels);
      await printHtmlOnWeb(html);
      return { ok: true, via: 'print' };
    } catch (err) {
      const messageText = err instanceof Error ? err.message : undefined;
      return { ok: false, reason: 'failed', message: messageText };
    }
  }

  // Primera interacción: siempre el chooser UI (OrderPdfActionSheet / tests).
  if (!options.chooseAction) {
    return { ok: false, reason: 'failed', message: t('order_share_pdf_save_failed') };
  }
  const action = await options.chooseAction();
  if (action === 'cancel') {
    return { ok: true, via: 'cancelled' };
  }

  const dialogTitle = t('order_number', { order: order.orderNumber });
  diag('orders', 'shareOrder.print.action', { action });

  try {
    const generated = await generateOrderPdf(order, labels);
    diag('orders', 'shareOrder.print.generated', {
      materialized: generated.materialized,
      hasBase64: Boolean(generated.base64),
      uriScheme: generated.uri.split(':')[0] ?? 'unknown',
    });

    if (action === 'save') {
      const saved = await saveOrderPdfFile(generated.uri, generated.fileName, {
        base64: generated.base64,
        html: generated.html,
      });
      if (saved.ok) return { ok: true, via: 'saved' };
      if (saved.reason === 'cancelled') {
        // Usuario cerró el picker SAF / diálogo de impresión → sin toast de error.
        return { ok: true, via: 'cancelled' };
      }
      return { ok: false, reason: 'failed', message: saved.message ?? t('order_share_pdf_save_failed') };
    }

    // Compartir: Sharing puede usar la URI Print sin READ de FileSystem (docs expo-print).
    // Si materializamos, preferimos el nombre amigable en nuestra caché.
    await shareOrderPdfFile(generated.uri, dialogTitle);
    return { ok: true, via: 'pdf' };
  } catch (err) {
    logError(err, 'shareOrder.print');
    const messageText = err instanceof Error ? err.message : undefined;
    return { ok: false, reason: 'failed', message: messageText };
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
