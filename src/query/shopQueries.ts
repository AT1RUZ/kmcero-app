/**
 * TanStack Query para catálogo / carrito (capítulo 04 P0).
 */

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addToCartAndWait,
  waitCartReservationJob,
  type AddToCartFlowOpts,
  type AddToCartInput,
} from '../api/purchase';
import {
  cartDiagFields,
  createAddress,
  deleteAddress,
  fetchMyAddresses,
  fetchCheckoutCart,
  fetchMyCartShop,
  fetchAllCatalogStoreNames,
  fetchProduct,
  fetchProducts,
  fetchShopPageBootstrap,
  normalizeCartShop,
  removeFromCart,
  setDefaultAddress,
  updateAddress,
  updateCartItem,
  subscribeToStock,
  unsubscribeFromStock,
  fetchMyStockSubscriptions,
  type CartShop,
  type CatalogProduct,
  type AddressInput,
  type UpdateAddressPayload,
} from '../api/shop';
import { useAuth } from '../auth/AuthContext';
import { diag } from '../telemetry/logger';
import { queryKeys } from './keys';
import {
  flattenProductPages,
  getProductsNextOffset,
  PRODUCTS_PAGE_SIZE,
} from './shopProductsPaging';

export { flattenProductPages, getProductsNextOffset, PRODUCTS_PAGE_SIZE } from './shopProductsPaging';

export type ShopProductsFilters = {
  search?: string;
  categorySlug?: string | null;
  /** Slugs de categoría (multi). Tiene prioridad sobre `categorySlug`. */
  categorySlugs?: string[];
  sortBy?: 'featured' | 'price-low' | 'price-high' | 'newest';
  brands?: string[];
  ratings?: number[];
  minPrice?: number;
  maxPrice?: number;
  /** @deprecated P6 usa infinite query; se ignora (siempre PRODUCTS_PAGE_SIZE). */
  limit?: number;
  /** @deprecated P6 usa infinite query; el offset lo gestiona pageParam. */
  offset?: number;
};

export type ShopProductsPage = Awaited<ReturnType<typeof fetchProducts>>;

/** Mapeo UI → GraphQL `sortBy` (precio legacy price_asc/desc; newest pasa tal cual). */
function sortByParam(sortBy: ShopProductsFilters['sortBy']): string | undefined {
  if (sortBy === 'price-low') return 'price_asc';
  if (sortBy === 'price-high') return 'price_desc';
  if (sortBy === 'newest') return 'newest';
  return undefined;
}

/** Filtro UI “desde N estrellas” → lista de enteros exactos para GraphQL `ratings`. */
function expandMinRatings(ratings?: number[]): number[] | undefined {
  if (!ratings?.length) return undefined;
  const min = Math.min(...ratings.filter((n) => Number.isFinite(n)));
  if (!Number.isFinite(min)) return undefined;
  const floor = Math.max(1, Math.min(5, Math.round(min)));
  const out: number[] = [];
  for (let n = floor; n <= 5; n += 1) out.push(n);
  return out;
}

export function useShopBootstrapQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.shop.bootstrap(),
    queryFn: () => fetchShopPageBootstrap({ featuredLimit: 8 }),
    enabled,
    staleTime: 60_000,
  });
}

/** Lista completa de tiendas (`seller.name`) para el sheet de filtros. */
export function useCatalogStoresQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.shop.stores(),
    queryFn: fetchAllCatalogStoreNames,
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useShopProductsQuery(filters: ShopProductsFilters, enabled = true) {
  const categories =
    filters.categorySlugs && filters.categorySlugs.length > 0
      ? filters.categorySlugs
      : filters.categorySlug
        ? [filters.categorySlug]
        : undefined;
  const brands = filters.brands?.length ? filters.brands : undefined;
  /** UI guarda mínimo de estrellas `[min]`; GraphQL filtra por enteros exactos → expandir a min..5. */
  const ratings = expandMinRatings(filters.ratings);
  const pageSize = PRODUCTS_PAGE_SIZE;

  return useInfiniteQuery({
    queryKey: queryKeys.shop.products({
      search: filters.search ?? '',
      category: filters.categorySlug ?? null,
      categories: categories ?? [],
      sortBy: filters.sortBy ?? 'featured',
      brands: brands ?? [],
      ratings: ratings ?? [],
      minPrice: filters.minPrice ?? null,
      maxPrice: filters.maxPrice ?? null,
      limit: pageSize,
    }),
    queryFn: ({ pageParam }) =>
      fetchProducts({
        search: filters.search?.trim() || undefined,
        categories,
        sortBy: sortByParam(filters.sortBy),
        brands,
        ratings,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        limit: pageSize,
        offset: pageParam,
      }),
    initialPageParam: 0,
    getNextPageParam: (last, _all, lastPageParam) =>
      getProductsNextOffset(last, lastPageParam, pageSize),
    enabled,
    staleTime: 30_000,
  });
}

export function useProductQuery(id: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: queryKeys.shop.product(id ?? ''),
    queryFn: () => fetchProduct(id!),
    enabled: Boolean(id) && enabled,
  });
}

export function useMyCartShopQuery(enabled = true) {
  const { hasToken, emailVerified } = useAuth();
  return useQuery({
    queryKey: queryKeys.shop.cart(),
    queryFn: fetchMyCartShop,
    enabled: enabled && hasToken && emailVerified,
    staleTime: 15_000,
    // Al montar ShopScreen / remounts: no servir solo cache stale.
    refetchOnMount: 'always',
  });
}

/** Carrito checkout (`myCart` + seller/flags; degradación seller-only antes de lean). */
export function useCheckoutCartQuery(enabled = true) {
  const { hasToken, emailVerified } = useAuth();
  const qc = useQueryClient();
  return useQuery({
    queryKey: queryKeys.shop.checkoutCart(),
    queryFn: fetchCheckoutCart,
    enabled: enabled && hasToken && emailVerified,
    staleTime: 10_000,
    refetchOnMount: 'always',
    // Si checkout aún no tiene cache, reutilizar myCart (seed post-add) para no pintar vacío.
    placeholderData: () => qc.getQueryData<CartShop>(queryKeys.shop.cart()),
  });
}

export function useMyAddressesQuery(enabled = true) {
  const { hasToken, emailVerified } = useAuth();
  return useQuery({
    queryKey: queryKeys.shop.addresses(),
    queryFn: fetchMyAddresses,
    enabled: enabled && hasToken && emailVerified,
    staleTime: 60_000,
  });
}

function useInvalidateAddresses() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: queryKeys.shop.addresses() });
}

export function useCreateAddressMutation() {
  const invalidate = useInvalidateAddresses();
  return useMutation({
    mutationFn: (input: AddressInput) => createAddress(input),
    onSuccess: () => {
      void invalidate();
    },
  });
}

export function useUpdateAddressMutation() {
  const invalidate = useInvalidateAddresses();
  return useMutation({
    mutationFn: (payload: UpdateAddressPayload) => updateAddress(payload),
    onSuccess: () => {
      void invalidate();
    },
  });
}

export function useDeleteAddressMutation() {
  const invalidate = useInvalidateAddresses();
  return useMutation({
    mutationFn: (id: string) => deleteAddress(id),
    onSuccess: () => {
      void invalidate();
    },
  });
}

export function useSetDefaultAddressMutation() {
  const invalidate = useInvalidateAddresses();
  return useMutation({
    mutationFn: (id: string) => setDefaultAddress(id),
    onSuccess: () => {
      void invalidate();
    },
  });
}

/**
 * Refresca el carrito y espera el refetch activo.
 * Catálogo en background (no bloquear apertura del drawer con bootstrap/products).
 */
export function useInvalidateShopCart() {
  const qc = useQueryClient();
  return async () => {
    void qc.invalidateQueries({ queryKey: queryKeys.shop.bootstrap() });
    void qc.invalidateQueries({ queryKey: ['shop', 'products'] });
    await Promise.all([
      qc.invalidateQueries({ queryKey: queryKeys.shop.cart() }),
      qc.invalidateQueries({ queryKey: queryKeys.shop.checkoutCart() }),
    ]);
  };
}

function seedCartFromUnknown(qc: ReturnType<typeof useQueryClient>, raw: unknown): CartShop {
  const cart = normalizeCartShop(raw);
  qc.setQueryData(queryKeys.shop.cart(), cart);
  // Misma semilla para checkout (query key distinta) — evita vacío si MyCartCheckout falla.
  qc.setQueryData(queryKeys.shop.checkoutCart(), cart);
  return cart;
}

export type AddToCartMutationVars = AddToCartInput & AddToCartFlowOpts;

export function useAddToCartMutation() {
  const qc = useQueryClient();
  const invalidate = useInvalidateShopCart();
  return useMutation({
    mutationFn: ({ productId, quantity, onStep, onAltchaProgress, signal }: AddToCartMutationVars) =>
      addToCartAndWait({ productId, quantity }, { onStep, onAltchaProgress, signal }),
    onSuccess: async (result) => {
      // Sembrar cache desde la mutación para no abrir el drawer con cache vacío (race).
      const seeded = seedCartFromUnknown(qc, result.cart);
      diag('cart', 'addToCart seed', {
        ...cartDiagFields(seeded),
        quantityCapped: Boolean(result.quantityCapped),
        queued: Boolean(result.queued),
      });
      await invalidate();
      const after = qc.getQueryData<CartShop>(queryKeys.shop.cart());
      if (after && after.items.length === 0) {
        diag('cart', 'myCart empty after add', {
          ...cartDiagFields(after),
          mutateItemsLen: seeded.items.length,
          mutateItemCount: seeded.itemCount,
          quantityCapped: Boolean(result.quantityCapped),
          hasJob: Boolean(result.job?.id),
          queued: Boolean(result.queued),
        });
      }
    },
  });
}

export function useUpdateCartItemMutation() {
  const qc = useQueryClient();
  const invalidate = useInvalidateShopCart();
  return useMutation({
    mutationFn: async (input: { cartItemId: string; quantity: number }) => {
      // qty ≤ 0 = quitar línea (mismo efecto que removeFromCart).
      if (input.quantity < 1) {
        return { cart: await removeFromCart(input.cartItemId), job: null };
      }
      const res = await updateCartItem(input);
      if (res.job?.id) await waitCartReservationJob(res.job.id);
      return res;
    },
    onSuccess: async (res) => {
      seedCartFromUnknown(qc, res.cart);
      await invalidate();
    },
  });
}

export function useRemoveFromCartMutation() {
  const qc = useQueryClient();
  const invalidate = useInvalidateShopCart();
  return useMutation({
    mutationFn: (cartItemId: string) => removeFromCart(cartItemId),
    onSuccess: async (cart) => {
      seedCartFromUnknown(qc, cart);
      await invalidate();
    },
  });
}

/** Une destacados del bootstrap con la página de productos (sin duplicar ids). */
export function mergeFeatured(
  featured: CatalogProduct[] | undefined,
  products: CatalogProduct[] | undefined,
): CatalogProduct[] {
  const list = featured ?? [];
  if (!products?.length) return list;
  const ids = new Set(list.map((p) => p.id));
  return [...list, ...products.filter((p) => !ids.has(p.id))];
}

export function useStockSubscriptionsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.shop.subscriptions(),
    queryFn: fetchMyStockSubscriptions,
    enabled,
    staleTime: 60_000,
  });
}

export function useSubscribeToStockMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (productId: string) => subscribeToStock(productId),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.shop.subscriptions() });
    },
  });
}

export function useUnsubscribeFromStockMutation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (productId: string) => unsubscribeFromStock(productId),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: queryKeys.shop.subscriptions() });
    },
  });
}
