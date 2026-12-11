/**
 * Helpers puros de paginado catálogo (P6.3) — sin Auth/NetInfo para tests.
 */

import type { CatalogProduct } from '../api/shop';

/** Página de catálogo (máx GraphQL 48). */
export const PRODUCTS_PAGE_SIZE = 24;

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
