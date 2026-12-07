/**
 * Pedidos del comprador: `myOrders(status, limit, offset)` (01 §2.6 C, Bearer + emailVerified).
 *
 * La guía no publica el selection set de `Order`. Los campos salen del schema real del mismo
 * backend usado por la app despachador (`PickupOrder`/`OrderItem`) + `subOrders` citado en la
 * guía. Si el servidor rechaza algún campo (GRAPHQL_VALIDATION_FAILED) se degrada a un nivel
 * con menos campos y se recuerda para el resto de la sesión.
 */

import type { MyOrdersVariables } from './graphql';
import { ApiError } from './errors';
import { graphqlRequest } from './graphqlClient';

export type BuyerOrderItem = {
  id: string;
  quantity: number;
  unitPrice: number | null;
  deliveryMethod: string | null;
  pickupPin: string | null;
  productId: string | null;
  title: string;
  image: string | null;
};

export type BuyerOrder = {
  id: string;
  orderNumber: string;
  status: string | null;
  paymentStatus: string | null;
  paymentMethod: string | null;
  total: number | null;
  createdAt: string | null;
  expiresAt: string | null;
  /** Ítems propios o, si el pedido raíz no los trae, los de sus sub-pedidos. */
  items: BuyerOrderItem[];
  subOrderCount: number;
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

/** Del más completo al mínimo. */
export const ORDER_SELECTION_LEVELS = [
  `${ORDER_SCALARS}${ORDER_ITEMS} subOrders { ${ORDER_SCALARS}${ORDER_ITEMS} }`,
  `${ORDER_SCALARS}${ORDER_ITEMS}`,
  ORDER_SCALARS,
] as const;

let selectionLevel = 0;

/** Solo tests. */
export function resetOrderSelectionLevelForTests(): void {
  selectionLevel = 0;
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
    createdAt: asString(r.createdAt),
    expiresAt: asString(r.expiresAt),
    items,
    subOrderCount: subOrders.length,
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
