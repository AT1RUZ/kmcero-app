/**
 * Métodos de pago del checkout según flags de tienda/sucursal (md §5).
 * Intersección: solo se ofrece un método si TODAS las líneas del carrito lo aceptan.
 */

import type { CartShopSeller, CartShopSellerBranch } from '../../api/shop';

/** Canales de UI → payload real (md §0 tabla). */
export type CheckoutPaymentUi =
  | 'efectivo'
  | 'zelle'
  | 'cash'
  | 'transfermovil'
  | 'laberinto';

export type CheckoutPaymentMeta = {
  id: CheckoutPaymentUi;
  /** Enum GraphQL createOrder o canal REST. */
  apiPaymentMethod: 'EFECTIVO' | 'ZELLE' | 'CASH' | 'transfermovil' | 'laberinto';
  channel: 'createOrder' | 'transfermovil' | 'laberinto';
};

export const CHECKOUT_PAYMENT_META: Record<CheckoutPaymentUi, CheckoutPaymentMeta> = {
  efectivo: { id: 'efectivo', apiPaymentMethod: 'EFECTIVO', channel: 'createOrder' },
  zelle: { id: 'zelle', apiPaymentMethod: 'ZELLE', channel: 'createOrder' },
  cash: { id: 'cash', apiPaymentMethod: 'CASH', channel: 'createOrder' },
  transfermovil: {
    id: 'transfermovil',
    apiPaymentMethod: 'transfermovil',
    channel: 'transfermovil',
  },
  laberinto: { id: 'laberinto', apiPaymentMethod: 'laberinto', channel: 'laberinto' },
};

type LinePaymentSource = {
  seller?: CartShopSeller | null;
  /** Sucursal elegida si entrega = PICKUP; si falta, se usan flags de tienda. */
  branch?: CartShopSellerBranch | null;
  deliveryMethod: 'SHIPPING' | 'PICKUP';
};

function flag(
  seller: CartShopSeller | null | undefined,
  branch: CartShopSellerBranch | null | undefined,
  key:
    | 'acceptsEfectivo'
    | 'acceptsZelle'
    | 'acceptsPayAtPickup'
    | 'acceptsTransfermovilPayment'
    | 'acceptsLaberintoPayment',
): boolean | null {
  // null = desconocido (sin seller en payload) → acceptsAll lo trata como no acepta.
  if (!seller) return null;
  // PICKUP: branch solo gana si el flag vino en el payload (boolean real).
  // Ausente/undefined → flags de tienda (md §5: sucursal/tienda).
  if (branch && typeof branch[key] === 'boolean') return branch[key];
  return Boolean(seller[key]);
}

function acceptsAll(
  lines: LinePaymentSource[],
  key:
    | 'acceptsEfectivo'
    | 'acceptsZelle'
    | 'acceptsPayAtPickup'
    | 'acceptsTransfermovilPayment'
    | 'acceptsLaberintoPayment',
): boolean {
  if (lines.length === 0) return false;
  // Intersección estricta: null/ausente = no aceptar (lean/fallback sin seller no inventa métodos).
  for (const line of lines) {
    if (flag(line.seller, line.branch, key) !== true) return false;
  }
  return true;
}

/**
 * Lista ordenada de métodos disponibles para el carrito actual.
 * Orden: Efectivo, Zelle, POS (cash), Transfermóvil, Laberinto.
 */
export function resolveAvailablePaymentMethods(lines: LinePaymentSource[]): CheckoutPaymentUi[] {
  const out: CheckoutPaymentUi[] = [];
  if (acceptsAll(lines, 'acceptsEfectivo')) out.push('efectivo');
  if (acceptsAll(lines, 'acceptsZelle')) out.push('zelle');
  if (acceptsAll(lines, 'acceptsPayAtPickup')) out.push('cash');
  if (acceptsAll(lines, 'acceptsTransfermovilPayment')) out.push('transfermovil');
  if (acceptsAll(lines, 'acceptsLaberintoPayment')) out.push('laberinto');
  return out;
}

export function paymentMethodToCreateOrderEnum(
  ui: CheckoutPaymentUi,
): 'EFECTIVO' | 'ZELLE' | 'CASH' | null {
  const meta = CHECKOUT_PAYMENT_META[ui];
  if (meta.channel !== 'createOrder') return null;
  return meta.apiPaymentMethod as 'EFECTIVO' | 'ZELLE' | 'CASH';
}
