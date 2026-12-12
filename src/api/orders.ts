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
};

export type BuyerOrderShipping = {
  name: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  zip: string | null;
  country: string | null;
  phone: string | null;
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
  cancelledAt: string | null;
  cancellationReason: string | null;
  shipping: BuyerOrderShipping | null;
  tmAwaitingStockReservation: boolean;
  /** Ítems propios o, si el pedido raíz no los trae, los de sus sub-pedidos. */
  items: BuyerOrderItem[];
  subOrderCount: number;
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

const ORDER_DETAIL_SCALARS = `
  ${ORDER_SCALARS}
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

const ORDER_DETAIL_ITEMS = `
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

/** Campos de listado que la web usa en banners (P7.1); degradan si el schema no los trae. */
const ORDER_LIST_EXTRAS = `
  tmAwaitingStockReservation
`;

/** Del más completo al mínimo (listado). */
export const ORDER_SELECTION_LEVELS = [
  `${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS} subOrders { ${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS} }`,
  `${ORDER_SCALARS}${ORDER_LIST_EXTRAS}${ORDER_ITEMS}`,
  `${ORDER_SCALARS}${ORDER_ITEMS} subOrders { ${ORDER_SCALARS}${ORDER_ITEMS} }`,
  `${ORDER_SCALARS}${ORDER_ITEMS}`,
  ORDER_SCALARS,
] as const;

/** Selection set de detalle (`order(id)`), degradable por schema. */
export const ORDER_DETAIL_SELECTION_LEVELS = [
  `${ORDER_DETAIL_SCALARS}${ORDER_DETAIL_ITEMS} subOrders { ${ORDER_DETAIL_SCALARS}${ORDER_DETAIL_ITEMS} }`,
  `${ORDER_DETAIL_SCALARS}${ORDER_DETAIL_ITEMS}`,
  `${ORDER_SCALARS}${ORDER_ITEMS} subOrders { ${ORDER_SCALARS}${ORDER_ITEMS} }`,
  `${ORDER_SCALARS}${ORDER_ITEMS}`,
  ORDER_SCALARS,
] as const;

let selectionLevel = 0;
let detailSelectionLevel = 0;
let refundEligibilitySelectionLevel = 0;
let refundMutationSelectionLevel = 0;
let cancelOrderSelectionLevel = 0;

/** Solo tests. */
export function resetOrderSelectionLevelForTests(): void {
  selectionLevel = 0;
  detailSelectionLevel = 0;
  refundEligibilitySelectionLevel = 0;
  refundMutationSelectionLevel = 0;
  cancelOrderSelectionLevel = 0;
}

export function isSchemaMismatchError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.serverCode === 'GRAPHQL_VALIDATION_FAILED') return true;
  return /Cannot query field|Unknown argument/i.test(err.message);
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

function asNumber(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function normalizeItem(raw: unknown): BuyerOrderItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id);
  if (!id) return null;
  const product = (r.product && typeof r.product === 'object' ? r.product : {}) as Record<string, unknown>;
  const images = Array.isArray(product.images) ? product.images : [];
  return {
    id,
    quantity: asNumber(r.quantity) ?? 1,
    unitPrice: asNumber(r.priceAtPurchase),
    deliveryMethod: asString(r.selectedDeliveryMethod),
    pickupPin: asString(r.pickupPin),
    pickupPinExpiresAt: asString(r.pickupPinExpiresAt),
    pickupPinExpirationLabel: asString(r.pickupPinExpirationLabel),
    productId: asString(product.id),
    title: asString(product.title) ?? '—',
    image: images.find((x): x is string => typeof x === 'string' && x.length > 0) ?? null,
  };
}

function normalizeItems(raw: unknown): BuyerOrderItem[] {
  return Array.isArray(raw)
    ? raw.map(normalizeItem).filter((i): i is BuyerOrderItem => i !== null)
    : [];
}

function normalizeShipping(r: Record<string, unknown>): BuyerOrderShipping | null {
  const shipping: BuyerOrderShipping = {
    name: asString(r.shippingName),
    address: asString(r.shippingAddress),
    city: asString(r.shippingCity),
    state: asString(r.shippingState),
    zip: asString(r.shippingZipCode) ?? asString(r.shippingZip),
    country: asString(r.shippingCountry),
    phone: asString(r.shippingPhone),
  };
  const hasAny = Object.values(shipping).some((v) => Boolean(v));
  return hasAny ? shipping : null;
}

function asBoolean(v: unknown): boolean {
  return v === true;
}

/** Normaliza un nodo `Order` (tolerante a campos ausentes). */
export function normalizeOrder(raw: unknown): BuyerOrder | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id);
  const orderNumber = asString(r.orderNumber);
  if (!id || !orderNumber) return null;
  const subOrders = Array.isArray(r.subOrders) ? r.subOrders : [];
  let items = normalizeItems(r.items);
  if (items.length === 0 && subOrders.length > 0) {
    items = subOrders.flatMap((s) =>
      s && typeof s === 'object' ? normalizeItems((s as Record<string, unknown>).items) : [],
    );
  }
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
    cancelledAt: asString(r.cancelledAt),
    cancellationReason: asString(r.cancellationReason),
    shipping: normalizeShipping(r),
    tmAwaitingStockReservation: asBoolean(r.tmAwaitingStockReservation),
    items,
    subOrderCount: subOrders.length,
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

export async function fetchMyOrders(vars: FetchMyOrdersVariables = {}): Promise<BuyerOrder[]> {
  for (;;) {
    try {
      const data = await graphqlRequest<{ myOrders: unknown }, FetchMyOrdersVariables>({
        query: myOrdersQuery(ORDER_SELECTION_LEVELS[selectionLevel]),
        operationName: 'MyOrders',
        variables: vars,
        withAuth: true,
      });
      const list = Array.isArray(data.myOrders) ? data.myOrders : [];
      return list.map(normalizeOrder).filter((o): o is BuyerOrder => o !== null);
    } catch (err) {
      if (isSchemaMismatchError(err) && selectionLevel < ORDER_SELECTION_LEVELS.length - 1) {
        selectionLevel += 1;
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
        detailSelectionLevel += 1;
        continue;
      }
      throw err;
    }
  }
}

const CANCEL_ORDER_SELECTIONS = [
  `{
    id
    orderNumber
    status
    paymentStatus
    cancellationReason
    cancelledAt
  }`,
  ``,
] as const;

export async function cancelOrder(id: string, reason?: string): Promise<BuyerOrder | null> {
  for (;;) {
    const sel = CANCEL_ORDER_SELECTIONS[cancelOrderSelectionLevel];
    try {
      const data = await graphqlRequest<{ cancelOrder: unknown }, CancelOrderVariables>({
        query: `
          mutation CancelOrder($id: ID!, $reason: String) {
            cancelOrder(id: $id, reason: $reason) ${sel}
          }
        `,
        operationName: 'CancelOrder',
        variables: { id, reason: reason?.trim() || undefined },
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
