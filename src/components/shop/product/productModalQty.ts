import type { CatalogProduct } from '../../../api/shop';

/** Límites de cantidad desde campos de catálogo documentados (dailyMin/Max). */
export function productQtyBounds(
  product: Pick<CatalogProduct, 'dailyMinQuantityPerUser' | 'dailyMaxQuantityPerUser'>,
): { minQ: number; maxQ: number | undefined } {
  const minQ = Math.max(1, product.dailyMinQuantityPerUser ?? 1);
  const maxQ =
    typeof product.dailyMaxQuantityPerUser === 'number' &&
    Number.isFinite(product.dailyMaxQuantityPerUser)
      ? product.dailyMaxQuantityPerUser
      : undefined;
  return { minQ, maxQ };
}

export function clampProductQty(qty: number, minQ: number, maxQ?: number): number {
  let next = Math.max(minQ, qty);
  if (maxQ !== undefined) next = Math.min(maxQ, next);
  return next;
}

export function stepProductQty(
  qty: number,
  delta: 1 | -1,
  minQ: number,
  maxQ?: number,
): number {
  return clampProductQty(qty + delta, minQ, maxQ);
}
