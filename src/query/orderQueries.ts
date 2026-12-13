/**
 * TanStack Query para «Mis pedidos» (`myOrders`, paginado por offset) y detalle P7.
 */

import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchMyOrders,
  fetchOrder,
  fetchOrderRefundEligibility,
} from '../api/orders';
import { useAuth } from '../auth/AuthContext';
import { queryKeys } from './keys';
import { getOrdersNextOffset, getOrdersPageLimit } from './ordersPaging';

export {
  ORDERS_FIRST_PAGE_SIZE,
  ORDERS_NEXT_PAGE_SIZE,
} from './ordersPaging';

export function useMyOrdersQuery(enabled = true) {
  const { hasToken, emailVerified } = useAuth();
  return useInfiniteQuery({
    queryKey: queryKeys.orders.list(),
    queryFn: ({ pageParam }) =>
      fetchMyOrders({ limit: getOrdersPageLimit(pageParam), offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last, _all, lastPageParam) =>
      getOrdersNextOffset(last.length, lastPageParam),
    enabled: enabled && hasToken && emailVerified,
    staleTime: 30_000,
  });
}

export function useOrderDetailQuery(orderId: string | null | undefined, enabled = true) {
  const { hasToken, emailVerified } = useAuth();
  const id = orderId?.trim() || '';
  return useQuery({
    queryKey: queryKeys.orders.detail(id),
    queryFn: () => fetchOrder(id),
    enabled: enabled && Boolean(id) && hasToken && emailVerified,
    staleTime: 15_000,
  });
}

export function useOrderRefundEligibilityQuery(
  orderId: string | null | undefined,
  enabled = true,
) {
  const { hasToken, emailVerified } = useAuth();
  const id = orderId?.trim() || '';
  return useQuery({
    queryKey: queryKeys.orders.refundEligibility(id),
    queryFn: () => fetchOrderRefundEligibility(id),
    enabled: enabled && Boolean(id) && hasToken && emailVerified,
    staleTime: 30_000,
  });
}

export function useInvalidateOrders() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: queryKeys.orders.root });
}
