/**
 * Helpers puros de paginado catálogo (P6.3) — sin Auth/NetInfo para tests.
 */

import type { CatalogProduct } from '../api/shop';

/** Primera página / pageSize catálogo (C15: 7–10). Máx GraphQL 48. */
export const PRODUCTS_PAGE_SIZE = 8;

export type ShopProductsPageLike = {
  products: CatalogProduct[];
  total: number;
  hasNextPage: boolean;
};

/** Siguiente offset si el servidor indica más páginas. */
export function getProductsNextOffset(
  last: Pick<ShopProductsPageLike, 'hasNextPage'>,
  lastOffset: number,
  pageSize: number = PRODUCTS_PAGE_SIZE,
): number | undefined {
  if (!last.hasNextPage) return undefined;
  return lastOffset + pageSize;
}

export function flattenProductPages(
  pages: ShopProductsPageLike[] | undefined,
): { products: CatalogProduct[]; total: number } {
  if (!pages?.length) return { products: [], total: 0 };
  const products = pages.flatMap((p) => p.products);
  return { products, total: pages[0]?.total ?? products.length };
}
