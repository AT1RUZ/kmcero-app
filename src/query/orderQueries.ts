/**
 * TanStack Query para «Mis pedidos» (`myOrders`, paginado por offset).
 */

import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { fetchMyOrders } from '../api/orders';
import { useAuth } from '../auth/AuthContext';
import { queryKeys } from './keys';

export const ORDERS_PAGE_SIZE = 20;

export function useMyOrdersQuery(enabled = true) {
  const { hasToken, emailVerified } = useAuth();
  return useInfiniteQuery({
    queryKey: queryKeys.orders.list(),
    queryFn: ({ pageParam }) => fetchMyOrders({ limit: ORDERS_PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, all) =>
      last.length < ORDERS_PAGE_SIZE ? undefined : all.length * ORDERS_PAGE_SIZE,
    enabled: enabled && hasToken && emailVerified,
    staleTime: 30_000,
  });
}

export function useInvalidateOrders() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: queryKeys.orders.root });
}
