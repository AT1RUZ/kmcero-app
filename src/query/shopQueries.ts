/**
 * TanStack Query para catálogo / carrito (capítulo 04 P0).
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  fetchMyCartShop,
  fetchProduct,
  fetchProducts,
  fetchShopPageBootstrap,
  normalizeCartShop,
  removeFromCart,
  setDefaultAddress,
  updateAddress,
  updateCartItem,
  type CartShop,
  type CatalogProduct,
  type CreateAddressInput,
  type UpdateAddressInput,
} from '../api/shop';
import { useAuth } from '../auth/AuthContext';
import { diag } from '../telemetry/logger';
import { queryKeys } from './keys';

export type ShopProductsFilters = {
  search?: string;
  categorySlug?: string | null;
  sortBy?: 'featured' | 'price-low' | 'price-high';
  limit?: number;
  offset?: number;
};

function sortByParam(sortBy: ShopProductsFilters['sortBy']): string | undefined {
  if (sortBy === 'price-low') return 'price_asc';
  if (sortBy === 'price-high') return 'price_desc';
  return undefined;
}

export function useShopBootstrapQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.shop.bootstrap(),
    queryFn: () => fetchShopPageBootstrap({ featuredLimit: 8 }),
    enabled,
    staleTime: 60_000,
  });
}

export function useShopProductsQuery(filters: ShopProductsFilters, enabled = true) {
  const categories = filters.categorySlug ? [filters.categorySlug] : undefined;
  return useQuery({
    queryKey: queryKeys.shop.products({
      search: filters.search ?? '',
      category: filters.categorySlug ?? null,
      sortBy: filters.sortBy ?? 'featured',
      limit: filters.limit ?? 24,
      offset: filters.offset ?? 0,
    }),
    queryFn: () =>
      fetchProducts({
        search: filters.search?.trim() || undefined,
        categories,
        sortBy: sortByParam(filters.sortBy),
        limit: filters.limit ?? 24,
        offset: filters.offset ?? 0,
      }),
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
    mutationFn: (input: CreateAddressInput) => createAddress(input),
    onSuccess: () => {
      void invalidate();
    },
  });
}

export function useUpdateAddressMutation() {
  const invalidate = useInvalidateAddresses();
  return useMutation({
    mutationFn: (input: UpdateAddressInput) => updateAddress(input),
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
    await qc.invalidateQueries({ queryKey: queryKeys.shop.cart() });
  };
}

function seedCartFromUnknown(qc: ReturnType<typeof useQueryClient>, raw: unknown): CartShop {
  const cart = normalizeCartShop(raw);
  qc.setQueryData(queryKeys.shop.cart(), cart);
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
