/**
 * Helpers puros de paginado «Mis pedidos» (offset + limit variables).
 * Primera página más grande; siguientes más cortas al llegar al final del scroll.
 */

/** Pedidos en la primera carga. */
export const ORDERS_FIRST_PAGE_SIZE = 4;

/** Pedidos por página al cargar más (scroll / «cargar más»). */
export const ORDERS_NEXT_PAGE_SIZE = 3;

/** Limit GraphQL según el offset de la página. */
export function getOrdersPageLimit(offset: number): number {
  return offset === 0 ? ORDERS_FIRST_PAGE_SIZE : ORDERS_NEXT_PAGE_SIZE;
}

/**
 * Siguiente offset si la última página vino llena (hay más resultados).
 * Offset: 0 → 4 → 7 → 10 …
 */
export function getOrdersNextOffset(
  lastPageLength: number,
  lastOffset: number,
): number | undefined {
  const limit = getOrdersPageLimit(lastOffset);
  if (lastPageLength < limit) return undefined;
  return lastOffset + limit;
}
