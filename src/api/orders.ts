/**
 * Pedidos del comprador: `myOrders(status, limit, offset)` (01 §2.6 C, Bearer + emailVerified).
 *
 * La guía no publica el selection set de `Order`. Los campos salen del schema real del mismo
 * backend usado por la app despachador (`PickupOrder`/`OrderItem`) + `subOrders` citado en la
 * guía. Si el servidor rechaza algún campo (GRAPHQL_VALIDATION_FAILED) se degrada a un nivel
 * con menos campos y se recuerda para el resto de la sesión.
 */

import type {
  CancelOrderVariables,
  MyOrdersVariables,
  OrderIdVariables,
  OrderVariables,
  RequestOrderRefundVariables,
} from './graphql';
import { ApiError } from './errors';
import { graphqlRequest } from './graphqlClient';
import { clampOrdersPage } from '../query/ordersPaging';
import { diag, diagErrorFields } from '../telemetry/logger';

export type BuyerOrderItem = {
  id: string;
  quantity: number;
  unitPrice: number | null;
  deliveryMethod: string | null;
  pickupPin: string | null;
  pickupPinExpiresAt: string | null;
  pickupPinExpirationLabel: string | null;
  productId: string | null;
  title: string;
  image: string | null;
  /** `product.seller.name` cuando el schema lo expone (mismo campo que el catálogo). */
  sellerName: string | null;
};

export type BuyerOrderShipping = {
  name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country: string | null;
  phone: string | null;
  /** CI del destinatario (Order.shippingIdentityCard), si el schema lo expone. */
  identityCard: string | null;
};

/** Sub-pedido / fila de seguimiento (multiproveedor o raíz). */
export type BuyerOrderFulfillment = {
  id: string;
  orderNumber: string | null;
  status: string | null;
  trackingNumber: string | null;
  carrier: string | null;
};

export type BuyerOrder = {
  id: string;
  orderNumber: string;
  status: string | null;
  paymentStatus: string | null;
  paymentMethod: string | null;
  total: number | null;
  subtotal: number | null;
  shippingCost: number | null;
  createdAt: string | null;
  expiresAt: string | null;
  paidAt: string | null;
  shippedAt: string | null;
  deliveredAt: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
  trackingNumber: string | null;
  carrier: string | null;
  shipping: BuyerOrderShipping | null;
  tmAwaitingStockReservation: boolean;
  /** Ítems propios o, si el pedido raíz no los trae, los de sus sub-pedidos. */
  items: BuyerOrderItem[];
  subOrderCount: number;
  /** Filas de envío/seguimiento (subOrders o el pedido raíz). */
  fulfillments: BuyerOrderFulfillment[];
};

/** Elegibilidad de devolución (`orderRefundEligibility`). Campos tolerantes al schema. */
export type OrderRefundEligibility = {
  eligible: boolean;
  reason: string | null;
  eligibleUntil: string | null;
  amount: number | null;
};

const ORDER_SCALARS = `
  id
  orderNumber
  status
  paymentStatus
  paymentMethod
  total
  createdAt
  expiresAt
`;

/** Shipping + totales + fechas de detalle (sin tracking; ZipCode = nombre real del schema). */
const ORDER_DETAIL_SHIPPING = `
  subtotal
  shippingCost
  paidAt
  cancelledAt
  cancellationReason
  shippingName
  shippingAddress
  shippingCity
  shippingState
  shippingZipCode
  shippingCountry
  shippingPhone
  tmAwaitingStockReservation
`;

/** Tracking / carrier / hitos de envío (opcionales; degradan solos). */
const ORDER_DETAIL_TRACKING = `
  shippedAt
  deliveredAt
  trackingNumber
  carrier
`;

/** Documento del destinatario en el pedido (opcional). */
const ORDER_DETAIL_IDENTITY = `
  shippingIdentityCard
`;

const ORDER_DETAIL_SCALARS = `
  ${ORDER_SCALARS}
  ${ORDER_DETAIL_SHIPPING}
  ${ORDER_DETAIL_TRACKING}
  ${ORDER_DETAIL_IDENTITY}
`;

/** Detalle con shipping pero sin tracking/identity (si el schema los rechaza). */
const ORDER_DETAIL_SCALARS_SHIPPING_ONLY = `
  ${ORDER_SCALARS}
  ${ORDER_DETAIL_SHIPPING}
`;

/** Ítems con PIN básico (fallback si el schema no expone expiry). */
const ORDER_ITEMS = `
  items {
    id
    quantity
    priceAtPurchase
    selectedDeliveryMethod
    pickupPin
    product { id title images }
  }
`;

/**
 * Ítems con PIN + caducidad (paridad web `GET_MY_ORDERS` / detalle P7).
 * El listado mobile pedía solo `pickupPin` sin expiry; la web sí pide el trío completo.
 */
const ORDER_ITEMS_WITH_PIN_META = `
  items {
    id
    quantity
    priceAtPurchase
    selectedDeliveryMethod
    pickupPin
    pickupPinExpiresAt
    pickupPinExpirationLabel
    product { id title images }
  }
`;

/** + seller (catálogo); degrada a ORDER_ITEMS_WITH_PIN_META. */
const ORDER_ITEMS_WITH_PIN_META_AND_SELLER = `
  items {
    id
    quantity
    priceAtPurchase
    selectedDeliveryMethod
    pickupPin
    pickupPinExpiresAt
    pickupPinExpirationLabel
    product { id title images seller { name } }
  }
`;

/** Alias histórico usados por detalle (mismo shape que listado enriquecido). */
const ORDER_DETAIL_ITEMS = ORDER_ITEMS_WITH_PIN_META;
const ORDER_DETAIL_ITEMS_WITH_SELLER = ORDER_ITEMS_WITH_PIN_META_AND_SELLER;

/** Campos de listado que la web usa en banners (P7.1); degradan si el schema no los trae. */
const ORDER_LIST_EXTRAS = `
  tmAwaitingStockReservation
`;

/**
 * Del más completo al mínimo (listado).
 *
 * QR de recogida = `orderNumber` + `items.selectedDeliveryMethod` (PICKUP).
 * `pickupPin` es solo para la sección PIN (no gate del QR).
 * Orden de degradación:
 * 1) Quitar `seller` **antes** que `subOrders` — PIN/método pueden vivir en subOrders.
 * 2) Quitar expiry / extras **antes** de soltar `subOrders`.
 * 3) Solo al final: niveles sin `subOrders` (sigue habiendo orderNumber + delivery + pin).
 */
export const ORDER_SELECTION_LEVELS = [
  `${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS_WITH_PIN_META_AND_SELLER} subOrders { ${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS_WITH_PIN_META_AND_SELLER} }`,
  `${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS_WITH_PIN_META} subOrders { ${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS_WITH_PIN_META} }`,
  `${ORDER_SCALARS}${ORDER_ITEMS} subOrders { ${ORDER_SCALARS}${ORDER_ITEMS} }`,
  `${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS_WITH_PIN_META_AND_SELLER}`,
  `${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS_WITH_PIN_META}`,
  `${ORDER_SCALARS}${ORDER_ITEMS}`,
] as const;

/**
 * Selection set de detalle (`order(id)`), degradable por schema.
 * Importante: no saltar de «con shipping» a ORDER_SCALARS sin un nivel intermedio —
 * un campo opcional inválido (zip/tracking) no debe borrar destinatario/dirección.
 */
export const ORDER_DETAIL_SELECTION_LEVELS = [
  `${ORDER_DETAIL_SCALARS}${ORDER_DETAIL_ITEMS_WITH_SELLER} subOrders { ${ORDER_DETAIL_SCALARS}${ORDER_DETAIL_ITEMS_WITH_SELLER} }`,
  `${ORDER_DETAIL_SCALARS_SHIPPING_ONLY}${ORDER_DETAIL_ITEMS_WITH_SELLER} subOrders { ${ORDER_DETAIL_SCALARS_SHIPPING_ONLY}${ORDER_DETAIL_ITEMS_WITH_SELLER} }`,
  `${ORDER_DETAIL_SCALARS_SHIPPING_ONLY}${ORDER_DETAIL_ITEMS} subOrders { ${ORDER_DETAIL_SCALARS_SHIPPING_ONLY}${ORDER_DETAIL_ITEMS} }`,
  `${ORDER_SCALARS}${ORDER_ITEMS} subOrders { ${ORDER_SCALARS}${ORDER_ITEMS} }`,
  `${ORDER_DETAIL_SCALARS}${ORDER_DETAIL_ITEMS_WITH_SELLER}`,
  `${ORDER_DETAIL_SCALARS_SHIPPING_ONLY}${ORDER_DETAIL_ITEMS_WITH_SELLER}`,
  `${ORDER_DETAIL_SCALARS_SHIPPING_ONLY}${ORDER_DETAIL_ITEMS}`,
  `${ORDER_SCALARS}${ORDER_ITEMS}`,
  ORDER_SCALARS,
] as const;

let selectionLevel = 0;
let detailSelectionLevel = 0;
let refundEligibilitySelectionLevel = 0;
let refundMutationSelectionLevel = 0;
let cancelOrderSelectionLevel = 0;

/**
 * Resetea el selection set recordado en memoria de módulo.
 * Obligatorio al montar «Mis pedidos»: Fast Refresh / una degradación previa
 * puede dejar la sesión en un nivel sin `subOrders` y sin PINs multi-seller.
 */
export function resetOrderSelectionLevels(): void {
  selectionLevel = 0;
  detailSelectionLevel = 0;
  refundEligibilitySelectionLevel = 0;
  refundMutationSelectionLevel = 0;
  cancelOrderSelectionLevel = 0;
}

/** @deprecated Usar `resetOrderSelectionLevels`. */
export function resetOrderSelectionLevelForTests(): void {
  resetOrderSelectionLevels();
}

export function getOrderListSelectionLevelForTests(): number {
  return selectionLevel;
}

export function isSchemaMismatchError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.serverCode === 'GRAPHQL_VALIDATION_FAILED') return true;
  return /Cannot query field|Unknown argument/i.test(err.message);
}

/**
 * Salta al siguiente nivel que elimine el campo rechazado, preferiendo
 * seguir con `subOrders` (donde viven los PINs multi-seller).
 */
export function nextOrderSelectionLevel(
  levels: readonly string[],
  current: number,
  err: unknown,
): number {
  if (current >= levels.length - 1) return current;
  const msg = err instanceof Error ? err.message : String(err);
  const after = current + 1;

  const jumpPreferringSubOrders = (predicate: (sel: string) => boolean): number | null => {
    const withSub = levels.findIndex(
      (sel, i) => i >= after && predicate(sel) && sel.includes('subOrders'),
    );
    if (withSub >= 0) return withSub;
    const any = levels.findIndex((sel, i) => i >= after && predicate(sel));
    return any >= 0 ? any : null;
  };

  if (/Cannot query field "seller"/i.test(msg) || /Unknown type "Seller"/i.test(msg)) {
    const jump = jumpPreferringSubOrders((sel) => !/\bseller\b/.test(sel));
    if (jump !== null) return jump;
  }
  if (/pickupPinExpiresAt|pickupPinExpirationLabel/i.test(msg)) {
    const jump = jumpPreferringSubOrders((sel) => !sel.includes('pickupPinExpiresAt'));
    if (jump !== null) return jump;
  }
  if (/tmAwaitingStockReservation/i.test(msg)) {
    const jump = jumpPreferringSubOrders((sel) => !sel.includes('tmAwaitingStockReservation'));
    if (jump !== null) return jump;
  }
  if (/trackingNumber|carrier|shippedAt|deliveredAt|shippingIdentityCard/i.test(msg)) {
    const jump = jumpPreferringSubOrders(
      (sel) =>
        !sel.includes('trackingNumber') &&
        !sel.includes('carrier') &&
        !sel.includes('shippedAt') &&
        !sel.includes('deliveredAt') &&
        !sel.includes('shippingIdentityCard'),
    );
    if (jump !== null) return jump;
  }
  if (/shippingZipCode|shippingZip\b|shippingName|shippingAddress|shippingPhone/i.test(msg)) {
    const jump = jumpPreferringSubOrders(
      (sel) => !sel.includes('shippingName') && !sel.includes('shippingZipCode'),
    );
    if (jump !== null) return jump;
  }
  if (/Cannot query field "subOrders"/i.test(msg)) {
    const jump = levels.findIndex((sel, i) => i >= after && !sel.includes('subOrders'));
    if (jump >= 0) return jump;
  }
  return after;
}

/** Sin `$status`: no se filtra y así no dependemos del tipo exacto del argumento. */
function myOrdersQuery(selection: string): string {
  return `
    query MyOrders($limit: Int, $offset: Int) {
      myOrders(limit: $limit, offset: $offset) { ${selection} }
    }
  `;
}

export type FetchMyOrdersVariables = Pick<MyOrdersVariables, 'limit' | 'offset'>;

function asString(v: unknown): string | null {
  return typeof v === 'string' && v.length > 0 ? v : null;
}

/** String tolerante: trim + números (teléfono/zip a veces llegan como Int). */
function asLooseString(v: unknown): string | null {
  if (typeof v === 'string') {
    const trimmed = v.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof v === 'number' && Number.isFinite(v)) {
    const s = String(v);
    return s.length > 0 ? s : null;
  }
  return null;
}

function firstLooseString(...vals: unknown[]): string | null {
  for (const v of vals) {
    const s = asLooseString(v);
    if (s) return s;
  }
  return null;
}

/** IDs GraphQL a veces llegan como número en JSON; no descartarlos. */
function asId(v: unknown): string | null {
  if (typeof v === 'string' && v.length > 0) return v;
  if (typeof v === 'number' && Number.isFinite(v)) {
    const s = String(Math.trunc(v));
    return s.length > 0 ? s : null;
  }
  return null;
}

/** PIN de recogida: string o número (algunos schemas lo exponen como Int). */
function asPickupPin(v: unknown): string | null {
  if (typeof v === 'number' && Number.isFinite(v)) {
    const s = String(Math.trunc(v));
    return s.length > 0 ? s : null;
  }
  if (typeof v === 'string') {
    const trimmed = v.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

/** Lee PIN tolerando alias de schema/web (`pin`, snake_case, etc.). */
function readPickupPinFields(r: Record<string, unknown>): {
  pickupPin: string | null;
  pickupPinExpiresAt: string | null;
  pickupPinExpirationLabel: string | null;
} {
  return {
    pickupPin: asPickupPin(
      r.pickupPin ?? r.pin ?? r.pickup_pin ?? r.pickupCode ?? r.pickup_code,
    ),
    pickupPinExpiresAt:
      asString(r.pickupPinExpiresAt) ??
      asString(r.pickup_pin_expires_at) ??
      asString(r.pinExpiresAt),
    pickupPinExpirationLabel:
      asString(r.pickupPinExpirationLabel) ??
      asString(r.pickup_pin_expiration_label) ??
      asString(r.pinExpirationLabel),
  };
}

function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function itemHasPickupPin(item: Pick<BuyerOrderItem, 'pickupPin'>): boolean {
  return typeof item.pickupPin === 'string' && item.pickupPin.trim().length > 0;
}

function normalizeItem(raw: unknown): BuyerOrderItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asId(r.id);
  if (!id) return null;
  const product = (r.product && typeof r.product === 'object' ? r.product : {}) as Record<string, unknown>;
  const images = Array.isArray(product.images) ? product.images : [];
  const seller =
    product.seller && typeof product.seller === 'object'
      ? (product.seller as Record<string, unknown>)
      : null;
  const pinFields = readPickupPinFields(r);
  return {
    id,
    quantity: asNumber(r.quantity) ?? 1,
    unitPrice: asNumber(r.priceAtPurchase),
    deliveryMethod: asString(r.selectedDeliveryMethod),
    pickupPin: pinFields.pickupPin,
    pickupPinExpiresAt: pinFields.pickupPinExpiresAt,
    pickupPinExpirationLabel: pinFields.pickupPinExpirationLabel,
    productId: asString(product.id),
    title: asString(product.title) ?? '—',
    image: images.find((x): x is string => typeof x === 'string' && x.length > 0) ?? null,
    sellerName: seller ? asString(seller.name) : null,
  };
}

function normalizeItems(raw: unknown): BuyerOrderItem[] {
  return Array.isArray(raw)
    ? raw.map(normalizeItem).filter((i): i is BuyerOrderItem => i !== null)
    : [];
}

/**
 * Une ítems raíz + sub-pedidos priorizando / inyectando `pickupPin`.
 * En multi-seller el PIN vive en subOrders aunque el raíz traiga ítems sin PIN.
 * Nunca descartamos PINs de subOrders solo porque el raíz ya tenga algún PIN.
 */
export function resolveOrderItemsWithPickupPins(
  rootItems: BuyerOrderItem[],
  subOrderItems: BuyerOrderItem[],
): BuyerOrderItem[] {
  if (rootItems.length === 0) return subOrderItems;
  if (subOrderItems.length === 0) return rootItems;

  const byId = new Map<string, BuyerOrderItem>();
  for (const item of rootItems) byId.set(item.id, item);

  const extrasWithPin: BuyerOrderItem[] = [];
  for (const sub of subOrderItems) {
    if (!itemHasPickupPin(sub)) continue;
    const prev = byId.get(sub.id);
    if (!prev) {
      extrasWithPin.push(sub);
      continue;
    }
    if (!itemHasPickupPin(prev)) {
      byId.set(sub.id, {
        ...prev,
        pickupPin: sub.pickupPin,
        pickupPinExpiresAt: sub.pickupPinExpiresAt ?? prev.pickupPinExpiresAt,
        pickupPinExpirationLabel: sub.pickupPinExpirationLabel ?? prev.pickupPinExpirationLabel,
        sellerName: prev.sellerName ?? sub.sellerName,
      });
    } else {
      byId.set(sub.id, {
        ...prev,
        pickupPinExpiresAt: prev.pickupPinExpiresAt ?? sub.pickupPinExpiresAt,
        pickupPinExpirationLabel: prev.pickupPinExpirationLabel ?? sub.pickupPinExpirationLabel,
        sellerName: prev.sellerName ?? sub.sellerName,
      });
    }
  }

  return [...byId.values(), ...extrasWithPin];
}

/** Fusiona PINs de un seed (p. ej. listado) en el detalle si el fetch los perdió. */
export function mergeOrderItemsPreferringPickupPins(
  primary: BuyerOrderItem[],
  fallback: BuyerOrderItem[],
): BuyerOrderItem[] {
  return resolveOrderItemsWithPickupPins(primary, fallback);
}

function normalizeShipping(r: Record<string, unknown>): BuyerOrderShipping | null {
  const nested =
    r.shipping && typeof r.shipping === 'object'
      ? (r.shipping as Record<string, unknown>)
      : null;
  const shipping: BuyerOrderShipping = {
    name: firstLooseString(r.shippingName, nested?.name, nested?.recipient, r.recipient),
    address: firstLooseString(
      r.shippingAddress,
      nested?.address,
      nested?.street,
      r.street,
    ),
    city: firstLooseString(r.shippingCity, nested?.city, r.city),
    state: firstLooseString(r.shippingState, nested?.state, r.state),
    zip: firstLooseString(
      r.shippingZipCode,
      r.shippingZip,
      nested?.zipCode,
      nested?.zip,
      r.zipCode,
    ),
    country: firstLooseString(r.shippingCountry, nested?.country, r.country),
    phone: firstLooseString(r.shippingPhone, nested?.phone, r.phone),
    identityCard: firstLooseString(
      r.shippingIdentityCard,
      nested?.identityCard,
      nested?.identityDocumentNumber,
    ),
  };
  const hasAny = Object.values(shipping).some((v) => Boolean(v));
  return hasAny ? shipping : null;
}

function normalizeFulfillment(raw: unknown): BuyerOrderFulfillment | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asId(r.id);
  if (!id) return null;
  return {
    id,
    orderNumber: asLooseString(r.orderNumber) ?? asLooseString(r.buyerOrderNumber),
    status: asLooseString(r.status),
    trackingNumber: asLooseString(r.trackingNumber),
    carrier: asLooseString(r.carrier),
  };
}

function asBoolean(v: unknown): boolean {
  return v === true;
}

/** Normaliza un nodo `Order` (tolerante a campos ausentes). */
export function normalizeOrder(raw: unknown): BuyerOrder | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asId(r.id);
  const orderNumber = asString(r.orderNumber);
  if (!id || !orderNumber) return null;
  const subOrders = Array.isArray(r.subOrders) ? r.subOrders : [];
  const rootItems = normalizeItems(r.items);
  const subOrderItems = subOrders.flatMap((s) =>
    s && typeof s === 'object' ? normalizeItems((s as Record<string, unknown>).items) : [],
  );
  const items = resolveOrderItemsWithPickupPins(rootItems, subOrderItems);
  const pinSummary = items
    .map((i) => i.pickupPin)
    .filter((p): p is string => typeof p === 'string' && p.trim().length > 0);
  // Diagnóstico: si el listado llega sin PIN, ver qué mandó el API en crudo.
  const rawRoot0 =
    Array.isArray(r.items) && r.items[0] && typeof r.items[0] === 'object'
      ? (r.items[0] as Record<string, unknown>)
      : null;
  const rawSub0 =
    subOrders[0] && typeof subOrders[0] === 'object'
      ? (() => {
          const so = subOrders[0] as Record<string, unknown>;
          const si = Array.isArray(so.items) && so.items[0] && typeof so.items[0] === 'object'
            ? (so.items[0] as Record<string, unknown>)
            : null;
          return si;
        })()
      : null;
  diag('orders', 'normalizeOrder', {
    orderNumber,
    rootItems: rootItems.length,
    subOrders: subOrders.length,
    subOrderItems: subOrderItems.length,
    items: items.length,
    pins: pinSummary.length,
    hasPin: pinSummary.length > 0,
    rawRootPin: rawRoot0
      ? {
          pickupPin: rawRoot0.pickupPin ?? null,
          pin: rawRoot0.pin ?? null,
          keys: Object.keys(rawRoot0).slice(0, 24),
          delivery: rawRoot0.selectedDeliveryMethod ?? null,
        }
      : null,
    rawSubPin: rawSub0
      ? {
          pickupPin: rawSub0.pickupPin ?? null,
          pin: rawSub0.pin ?? null,
          keys: Object.keys(rawSub0).slice(0, 24),
          delivery: rawSub0.selectedDeliveryMethod ?? null,
        }
      : null,
  });
  const shipping =
    normalizeShipping(r) ??
    subOrders
      .map((s) =>
        s && typeof s === 'object'
          ? normalizeShipping(s as Record<string, unknown>)
          : null,
      )
      .find((x): x is BuyerOrderShipping => x !== null) ??
    null;

  const subFulfillments = subOrders
    .map(normalizeFulfillment)
    .filter((f): f is BuyerOrderFulfillment => f !== null);
  const rootTracking = asLooseString(r.trackingNumber);
  const rootCarrier = asLooseString(r.carrier);
  const fulfillments: BuyerOrderFulfillment[] =
    subFulfillments.length > 0
      ? subFulfillments
      : [
          {
            id,
            orderNumber,
            status: asLooseString(r.status),
            trackingNumber: rootTracking,
            carrier: rootCarrier,
          },
        ];

  return {
    id,
    orderNumber,
    status: asString(r.status),
    paymentStatus: asString(r.paymentStatus),
    paymentMethod: asString(r.paymentMethod),
    total: asNumber(r.total),
    subtotal: asNumber(r.subtotal),
    shippingCost: asNumber(r.shippingCost),
    createdAt: asString(r.createdAt),
    expiresAt: asString(r.expiresAt),
    paidAt: asString(r.paidAt),
    shippedAt: asString(r.shippedAt),
    deliveredAt: asString(r.deliveredAt),
    cancelledAt: asString(r.cancelledAt),
    cancellationReason: asString(r.cancellationReason),
    trackingNumber: rootTracking,
    carrier: rootCarrier,
    shipping,
    tmAwaitingStockReservation: asBoolean(r.tmAwaitingStockReservation),
    items,
    subOrderCount: subOrders.length,
    fulfillments,
  };
}

/** Normaliza la respuesta de `orderRefundEligibility` (shape flexible). */
export function normalizeRefundEligibility(raw: unknown): OrderRefundEligibility {
  if (typeof raw === 'boolean') {
    return { eligible: raw, reason: null, eligibleUntil: null, amount: null };
  }
  if (!raw || typeof raw !== 'object') {
    return { eligible: false, reason: null, eligibleUntil: null, amount: null };
  }
  const r = raw as Record<string, unknown>;
  const eligible =
    r.eligible === true ||
    r.isEligible === true ||
    (typeof r.eligible === 'string' && r.eligible.toLowerCase() === 'true');
  return {
    eligible,
    reason:
      asString(r.reason) ??
      asString(r.message) ??
      asString(r.ineligibilityReason) ??
      asString(r.denialReason),
    eligibleUntil: asString(r.eligibleUntil) ?? asString(r.expiresAt),
    amount: asNumber(r.amount) ?? asNumber(r.maxAmount),
  };
}

/** ¿Tiene sentido pedir detalle para recuperar PIN ausente en listado? */
export function orderEligibleForPickupPinEnrichment(
  order: Pick<BuyerOrder, 'items' | 'paymentStatus' | 'status'>,
): boolean {
  if (order.items.some(itemHasPickupPin)) return false;
  if (isOrderPaid(order)) return true;
  const s = (order.status ?? '').toUpperCase();
  return (
    s === 'READY_FOR_PICKUP' ||
    s === 'CONFIRMED' ||
    s === 'PROCESSING' ||
    s === 'SHIPPED' ||
    s === 'DELIVERED' ||
    s === 'COMPLETED'
  );
}

/**
 * Si el listado llegó sin PIN, pide `order(id)` (selection de detalle) y fusiona PINs.
 * Solo afecta la UI del PIN; el bloque QR no depende de `pickupPin`.
 */
export async function enrichBuyerOrderPickupPins(order: BuyerOrder): Promise<BuyerOrder> {
  if (!orderEligibleForPickupPinEnrichment(order)) return order;
  diag('orders', 'enrichPickupPins.fetch', {
    orderNumber: order.orderNumber,
    id: order.id,
    status: order.status,
    paymentStatus: order.paymentStatus,
  });
  try {
    const detail = await fetchOrder(order.id);
    if (!detail) {
      diag('orders', 'enrichPickupPins.empty', { orderNumber: order.orderNumber });
      return order;
    }
    const mergedItems = mergeOrderItemsPreferringPickupPins(order.items, detail.items);
    const pinCount = mergedItems.filter(itemHasPickupPin).length;
    diag('orders', 'enrichPickupPins.result', {
      orderNumber: order.orderNumber,
      detailItems: detail.items.length,
      pinCount,
      hasPin: pinCount > 0,
    });
    if (pinCount === 0) return order;
    return {
      ...order,
      items: mergedItems,
      subOrderCount: Math.max(order.subOrderCount, detail.subOrderCount),
      fulfillments:
        detail.fulfillments.length > 0 ? detail.fulfillments : order.fulfillments,
      shipping: detail.shipping ?? order.shipping,
      subtotal: detail.subtotal ?? order.subtotal,
      shippingCost: detail.shippingCost ?? order.shippingCost,
      total: detail.total ?? order.total,
      trackingNumber: detail.trackingNumber ?? order.trackingNumber,
      carrier: detail.carrier ?? order.carrier,
      shippedAt: detail.shippedAt ?? order.shippedAt,
      deliveredAt: detail.deliveredAt ?? order.deliveredAt,
      tmAwaitingStockReservation:
        order.tmAwaitingStockReservation || detail.tmAwaitingStockReservation,
    };
  } catch (err) {
    diag('orders', 'enrichPickupPins.fail', {
      orderNumber: order.orderNumber,
      ...diagErrorFields(err),
    });
    return order;
  }
}

const ENRICH_PIN_CONCURRENCY = 4;
const ENRICH_PIN_MAX_PER_PAGE = 8;

/** Enriquecimiento PIN en background tras `myOrders` (no es gate del QR). */
async function enrichOrdersMissingPickupPins(orders: BuyerOrder[]): Promise<BuyerOrder[]> {
  const targets = orders
    .filter(orderEligibleForPickupPinEnrichment)
    .slice(0, ENRICH_PIN_MAX_PER_PAGE);
  if (targets.length === 0) return orders;
  diag('orders', 'fetchMyOrders.enrichStart', { count: targets.length });
  const byId = new Map<string, BuyerOrder>();
  for (let i = 0; i < targets.length; i += ENRICH_PIN_CONCURRENCY) {
    const batch = targets.slice(i, i + ENRICH_PIN_CONCURRENCY);
    const results = await Promise.all(batch.map((o) => enrichBuyerOrderPickupPins(o)));
    for (const enriched of results) {
      if (enriched.items.some(itemHasPickupPin)) byId.set(enriched.id, enriched);
    }
  }
  if (byId.size === 0) {
    diag('orders', 'fetchMyOrders.enrichNone', { attempted: targets.length });
    return orders;
  }
  diag('orders', 'fetchMyOrders.enrichOk', { enriched: byId.size });
  return orders.map((o) => byId.get(o.id) ?? o);
}

export async function fetchMyOrders(vars: FetchMyOrdersVariables = {}): Promise<BuyerOrder[]> {
  for (;;) {
    const level = selectionLevel;
    const selection = ORDER_SELECTION_LEVELS[level];
    diag('orders', 'fetchMyOrders.try', {
      level,
      hasSubOrders: selection.includes('subOrders'),
      hasSeller: /\bseller\b/.test(selection),
      hasPinExpiry: selection.includes('pickupPinExpiresAt'),
      hasPickupPin: selection.includes('pickupPin'),
      offset: vars.offset ?? 0,
      limit: vars.limit ?? null,
    });
    try {
      const data = await graphqlRequest<{ myOrders: unknown }, FetchMyOrdersVariables>({
        query: myOrdersQuery(selection),
        operationName: 'MyOrders',
        variables: vars,
        withAuth: true,
      });
      const list = Array.isArray(data.myOrders) ? data.myOrders : [];
      let orders = list.map(normalizeOrder).filter((o): o is BuyerOrder => o !== null);
      const rawCount = orders.length;
      orders = clampOrdersPage(orders, vars);
      if (orders.length < rawCount) {
        diag('orders', 'fetchMyOrders.clamp', {
          rawCount,
          clamped: orders.length,
          limit: vars.limit ?? null,
          offset: vars.offset ?? 0,
        });
      }
      const withPinBefore = orders.filter((o) => o.items.some(itemHasPickupPin)).length;
      diag('orders', 'fetchMyOrders.ok', {
        level,
        count: orders.length,
        rawCount,
        withPin: withPinBefore,
      });
      // Recuperar PINs ausentes en listado (sección PIN; el QR ya usa orderNumber).
      if (withPinBefore === 0 && orders.some(orderEligibleForPickupPinEnrichment)) {
        orders = await enrichOrdersMissingPickupPins(orders);
        diag('orders', 'fetchMyOrders.afterEnrich', {
          count: orders.length,
          withPin: orders.filter((o) => o.items.some(itemHasPickupPin)).length,
        });
      }
      return orders;
    } catch (err) {
      if (isSchemaMismatchError(err) && selectionLevel < ORDER_SELECTION_LEVELS.length - 1) {
        const next = nextOrderSelectionLevel(ORDER_SELECTION_LEVELS, selectionLevel, err);
        const to = next > selectionLevel ? next : selectionLevel + 1;
        diag('orders', 'fetchMyOrders.degrade', {
          from: selectionLevel,
          to,
          ...diagErrorFields(err),
        });
        selectionLevel = to;
        continue;
      }
      throw err;
    }
  }
}

function orderDetailQuery(selection: string): string {
  return `
    query Order($id: ID!) {
      order(id: $id) { ${selection} }
    }
  `;
}

/** Detalle de un pedido (`order(id)`). Degrada selection set si el schema rechaza campos. */
export async function fetchOrder(id: string): Promise<BuyerOrder | null> {
  for (;;) {
    try {
      const data = await graphqlRequest<{ order: unknown }, OrderVariables>({
        query: orderDetailQuery(ORDER_DETAIL_SELECTION_LEVELS[detailSelectionLevel]),
        operationName: 'Order',
        variables: { id },
        withAuth: true,
      });
      return normalizeOrder(data.order);
    } catch (err) {
      if (
        isSchemaMismatchError(err) &&
        detailSelectionLevel < ORDER_DETAIL_SELECTION_LEVELS.length - 1
      ) {
        detailSelectionLevel = nextOrderSelectionLevel(
          ORDER_DETAIL_SELECTION_LEVELS,
          detailSelectionLevel,
          err,
        );
        continue;
      }
      throw err;
    }
  }
}

/**
 * `cancelOrder` devuelve `Order!` (no Boolean). El fallback vacío provocaba
 * GRAPHQL_VALIDATION_FAILED: must have a selection of subfields.
 */
const CANCEL_ORDER_SELECTIONS = [
  `{
    id
    orderNumber
    status
    paymentStatus
    cancellationReason
    cancelledAt
  }`,
  `{
    id
    orderNumber
    status
  }`,
] as const;

/** Motivo por defecto si la UI no envía texto (el schema exige `String!`). */
export const DEFAULT_CANCEL_ORDER_REASON = 'Cancelado por el usuario';

export async function cancelOrder(id: string, reason?: string): Promise<BuyerOrder | null> {
  const reasonNonNull = reason?.trim() || DEFAULT_CANCEL_ORDER_REASON;
  for (;;) {
    const sel = CANCEL_ORDER_SELECTIONS[cancelOrderSelectionLevel];
    try {
      const data = await graphqlRequest<{ cancelOrder: unknown }, CancelOrderVariables>({
        query: `
          mutation CancelOrder($id: ID!, $reason: String!) {
            cancelOrder(id: $id, reason: $reason) ${sel}
          }
        `,
        operationName: 'CancelOrder',
        variables: { id, reason: reasonNonNull },
        withAuth: true,
      });
      if (data.cancelOrder === true) return null;
      return normalizeOrder(data.cancelOrder);
    } catch (err) {
      if (
        isSchemaMismatchError(err) &&
        cancelOrderSelectionLevel < CANCEL_ORDER_SELECTIONS.length - 1
      ) {
        cancelOrderSelectionLevel += 1;
        continue;
      }
      throw err;
    }
  }
}

const REFUND_ELIGIBILITY_SELECTIONS = [
  `{ eligible reason eligibleUntil amount }`,
  `{ eligible message eligibleUntil amount }`,
  ``, // escalar JSON / Boolean
] as const;

export async function fetchOrderRefundEligibility(
  orderId: string,
): Promise<OrderRefundEligibility> {
  for (;;) {
    const sel = REFUND_ELIGIBILITY_SELECTIONS[refundEligibilitySelectionLevel];
    try {
      const data = await graphqlRequest<{ orderRefundEligibility: unknown }, OrderIdVariables>({
        query: `
          query OrderRefundEligibility($orderId: ID!) {
            orderRefundEligibility(orderId: $orderId) ${sel}
          }
        `,
        operationName: 'OrderRefundEligibility',
        variables: { orderId },
        withAuth: true,
      });
      return normalizeRefundEligibility(data.orderRefundEligibility);
    } catch (err) {
      if (
        isSchemaMismatchError(err) &&
        refundEligibilitySelectionLevel < REFUND_ELIGIBILITY_SELECTIONS.length - 1
      ) {
        refundEligibilitySelectionLevel += 1;
        continue;
      }
      throw err;
    }
  }
}

const REFUND_MUTATION_SELECTIONS = [
  `{ id status }`,
  ``,
] as const;

export async function requestOrderRefund(
  orderId: string,
  reason?: string,
): Promise<unknown> {
  for (;;) {
    const sel = REFUND_MUTATION_SELECTIONS[refundMutationSelectionLevel];
    try {
      const data = await graphqlRequest<{ requestOrderRefund: unknown }, RequestOrderRefundVariables>({
        query: `
          mutation RequestOrderRefund($orderId: ID!, $reason: String) {
            requestOrderRefund(orderId: $orderId, reason: $reason) ${sel}
          }
        `,
        operationName: 'RequestOrderRefund',
        variables: { orderId, reason: reason?.trim() || undefined },
        withAuth: true,
      });
      return data.requestOrderRefund;
    } catch (err) {
      if (
        isSchemaMismatchError(err) &&
        refundMutationSelectionLevel < REFUND_MUTATION_SELECTIONS.length - 1
      ) {
        refundMutationSelectionLevel += 1;
        continue;
      }
      throw err;
    }
  }
}

/* ------------------------------------------------------------------ */
/* Reglas de UI                                                       */
/* ------------------------------------------------------------------ */

export function isTransfermovilMethod(method: string | null | undefined): boolean {
  if (!method) return false;
  const m = method.toUpperCase().replace(/[\s_-]/g, '');
  return m === 'TM' || m.includes('TRANSFERMOVIL') || m.includes('TRANSFERMÓVIL');
}

export function isOrderPaid(order: Pick<BuyerOrder, 'paymentStatus'>): boolean {
  const s = (order.paymentStatus ?? '').toUpperCase();
  return s === 'COMPLETED' || s === 'PAID';
}

const CLOSED_ORDER_STATUSES = new Set(['CANCELLED', 'REFUNDED', 'DELIVERED']);

/**
 * ¿Ofrecer «Retomar pago»? Solo Transfermóvil, pago PENDING, pedido abierto y plazo no vencido.
 * El servidor (`pay-session`) tiene la última palabra (`paid` / `expired`).
 */
export function canResumeTransfermovilPayment(order: BuyerOrder, now = Date.now()): boolean {
  if (!isTransfermovilMethod(order.paymentMethod)) return false;
  if ((order.paymentStatus ?? '').toUpperCase() !== 'PENDING') return false;
  if (CLOSED_ORDER_STATUSES.has((order.status ?? '').toUpperCase())) return false;
  if (order.expiresAt) {
    const exp = Date.parse(order.expiresAt);
    if (Number.isFinite(exp) && exp <= now) return false;
  }
  return true;
}

/**
 * ¿Mostrar «Cancelar pedido»? El servidor valida elegibilidad real;
 * aquí solo ocultamos estados terminales obvios.
 */
export function canCancelOrder(order: Pick<BuyerOrder, 'status'>): boolean {
  return !CLOSED_ORDER_STATUSES.has((order.status ?? '').toUpperCase());
}

/** Une páginas sin duplicar pedidos (un pedido nuevo desplaza el offset entre páginas). */
export function mergeOrderPages(pages: BuyerOrder[][] | undefined): BuyerOrder[] {
  const seen = new Set<string>();
  const out: BuyerOrder[] = [];
  for (const page of pages ?? []) {
    for (const o of page) {
      if (seen.has(o.id)) continue;
      seen.add(o.id);
      out.push(o);
    }
  }
  return out;
}
