import type { BuyerOrder, BuyerOrderItem } from '../../api/orders';
import { buildHistoryEntries } from '../../components/orders/OrderDetailHistory';
import {
  orderDisplayTotals,
  orderItemsSubtotal,
  orderMultiSellerNote,
} from './orderDetailHelpers';

function item(partial: Partial<BuyerOrderItem> = {}): BuyerOrderItem {
  return {
    id: 'i1',
    quantity: 2,
    unitPrice: 10,
    deliveryMethod: 'SHIPPING',
    pickupPin: null,
    pickupPinExpiresAt: null,
    pickupPinExpirationLabel: null,
    productId: 'p1',
    title: 'Aceite',
    image: null,
    sellerName: 'PROGAS',
    ...partial,
  };
}

function order(partial: Partial<BuyerOrder> = {}): BuyerOrder {
  return {
    id: 'o1',
    orderNumber: 'KM-1',
    status: 'CONFIRMED',
    paymentStatus: 'COMPLETED',
    paymentMethod: 'TRANSFERMOVIL',
    total: null,
    subtotal: null,
    shippingCost: 5,
    createdAt: '2026-12-04T11:00:00Z',
    expiresAt: null,
    paidAt: '2026-12-04T11:05:00Z',
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    cancellationReason: null,
    trackingNumber: null,
    carrier: null,
    shipping: null,
    tmAwaitingStockReservation: false,
    items: [item()],
    subOrderCount: 0,
    fulfillments: [],
    ...partial,
  };
}

describe('orderDetailHelpers totals / history', () => {
  it('orderItemsSubtotal suma qty × precio', () => {
    expect(orderItemsSubtotal([item(), item({ id: 'i2', quantity: 1, unitPrice: 3 })])).toBe(23);
  });

  it('orderDisplayTotals deriva subtotal y total si el API no los trae', () => {
    expect(orderDisplayTotals(order())).toEqual({
      subtotal: 20,
      shippingCost: 5,
      total: 25,
    });
  });

  it('orderDisplayTotals respeta subtotal/total del API', () => {
    expect(
      orderDisplayTotals(order({ subtotal: 18, total: 22, shippingCost: 4 })),
    ).toEqual({ subtotal: 18, shippingCost: 4, total: 22 });
  });

  it('orderMultiSellerNote solo multiproveedor', () => {
    expect(orderMultiSellerNote(order())).toBeNull();
    expect(
      orderMultiSellerNote(
        order({
          items: [item(), item({ id: 'i2', sellerName: 'Otra' })],
        }),
      ),
    ).toMatch(/2/);
  });

  it('buildHistoryEntries incluye created/paid y shipped/delivered', () => {
    const entries = buildHistoryEntries(
      order({
        shippedAt: '2026-12-05T10:00:00Z',
        deliveredAt: '2026-12-06T10:00:00Z',
      }),
    );
    expect(entries.map((e) => e.id)).toEqual(['delivered', 'shipped', 'paid', 'created']);
  });

  it('buildHistoryEntries vacío sin fechas', () => {
    expect(
      buildHistoryEntries(
        order({
          createdAt: null,
          paidAt: null,
          shippedAt: null,
          deliveredAt: null,
          cancelledAt: null,
        }),
      ),
    ).toEqual([]);
  });
});
