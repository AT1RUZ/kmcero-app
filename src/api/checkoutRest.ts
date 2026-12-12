/**
 * REST de checkout no-GraphQL: Laberinto y Stripe (md §3.4 / §3.5).
 * Transfermóvil va por `purchase.payTransfermovil`; presencial por `purchase.createOrder`.
 */

import { apiRequestJson } from './httpClient';
import type {
  CheckoutRequest,
  CheckoutResponse,
  ItemDeliveryMethod,
  LaberintoCheckoutResponse,
} from './types';

export type LaberintoCheckoutInput = {
  shippingAddressId: string;
  itemDeliveryMethods: ItemDeliveryMethod[];
};

/** `POST /api/checkout/laberinto` — `itemDeliveryMethods` como string JSON. */
export async function checkoutLaberinto(
  input: LaberintoCheckoutInput,
): Promise<LaberintoCheckoutResponse> {
  return apiRequestJson<LaberintoCheckoutResponse>({
    method: 'POST',
    path: '/api/checkout/laberinto',
    withAuth: true,
    withDevicePass: false,
    body: JSON.stringify({
      metadata: {
        shippingAddressId: input.shippingAddressId,
        itemDeliveryMethods: JSON.stringify(input.itemDeliveryMethods),
      },
    }),
  });
}

export async function fetchLaberintoStatus(
  pendingId: string,
  opts?: { forcePoll?: boolean },
): Promise<{ status: string; orderId?: string; retryAfterMs?: number; [k: string]: unknown }> {
  return apiRequestJson({
    method: 'GET',
    path: `/api/payments/laberinto/status/${encodeURIComponent(pendingId)}`,
    query: opts?.forcePoll ? { forcePoll: '1' } : undefined,
    withAuth: true,
    withDevicePass: false,
  });
}

export async function cancelLaberintoPending(pendingId: string): Promise<{ ok: boolean }> {
  return apiRequestJson({
    method: 'POST',
    path: `/api/payments/laberinto/cancel/${encodeURIComponent(pendingId)}`,
    withAuth: true,
    withDevicePass: false,
  });
}

export type StripeCheckoutInput = {
  paymentMethod: string;
  shippingAddressId: string;
  itemDeliveryMethods: ItemDeliveryMethod[];
};

/** `POST /api/checkout` (Stripe) — secundario / suele restringido en Cuba. */
export async function checkoutStripe(input: StripeCheckoutInput): Promise<CheckoutResponse> {
  const body: CheckoutRequest = {
    paymentMethod: input.paymentMethod,
    metadata: {
      shippingAddressId: input.shippingAddressId,
      itemDeliveryMethods: JSON.stringify(input.itemDeliveryMethods),
    },
  };
  return apiRequestJson<CheckoutResponse>({
    method: 'POST',
    path: '/api/checkout',
    withAuth: true,
    withDevicePass: false,
    body: JSON.stringify(body),
  });
}
