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

/**
 * Safety net: si la API ignora `limit`/`offset` y devuelve de más, recorta a la página pedida.
 * - Siempre capea a `limit`.
 * - Si `offset > 0` y la respuesta parece lista completa (`length > offset`),
 *   aplica la ventana `[offset, offset + limit)`.
 */
export function clampOrdersPage<T>(
  items: T[],
  vars: { limit?: number | null; offset?: number | null },
): T[] {
  const limit = vars.limit;
  if (typeof limit !== 'number' || !Number.isFinite(limit) || limit <= 0) {
    return items;
  }
  const pageLimit = Math.floor(limit);
  if (items.length <= pageLimit) return items;

  const offset =
    typeof vars.offset === 'number' && Number.isFinite(vars.offset) && vars.offset > 0
      ? Math.floor(vars.offset)
      : 0;

  if (offset > 0 && items.length > offset) {
    return items.slice(offset, offset + pageLimit);
  }
  return items.slice(0, pageLimit);
}
