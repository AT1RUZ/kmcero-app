import { setLocaleForTests } from '../../i18n';
import type { BuyerOrder, BuyerOrderItem } from '../../api/orders';
import {
  formatCardMoney,
  formatOrderListTimestamp,
  formatRelativeTime,
  orderPaymentNote,
  orderSellerSummary,
  paymentMethodBadgeLabel,
  uniqueOrderSellerNames,
} from './orderListHelpers';

function item(partial: Partial<BuyerOrderItem> = {}): BuyerOrderItem {
  return {
    id: 'i1',
    quantity: 1,
    unitPrice: 10,
    deliveryMethod: null,
    pickupPin: null,
    pickupPinExpiresAt: null,
    pickupPinExpirationLabel: null,
    productId: null,
    title: 'Gas',
    image: null,
    sellerName: null,
    ...partial,
  };
}

function order(partial: Partial<BuyerOrder> = {}): BuyerOrder {
  return {
    id: 'o1',
    orderNumber: '241126-65TQG',
    status: 'DELIVERED',
    paymentStatus: 'COMPLETED',
    paymentMethod: 'POS',
    total: 51,
    subtotal: 51,
    shippingCost: 0,
    createdAt: '2026-11-25T12:00:00Z',
    expiresAt: null,
    paidAt: '2026-11-25T12:05:00Z',
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    cancellationReason: null,
    trackingNumber: null,
    carrier: null,
    shipping: null,
    tmAwaitingStockReservation: false,
    items: [item({ sellerName: 'PROGAS' })],
    subOrderCount: 0,
    fulfillments: [
      {
        id: 'o1',
        orderNumber: '241126-65TQG',
        status: 'DELIVERED',
        trackingNumber: null,
        carrier: null,
      },
    ],
    ...partial,
  };
}

describe('orderListHelpers', () => {
  afterEach(() => setLocaleForTests(null));

  it('uniqueOrderSellerNames dedupe y omite vacíos', () => {
    expect(
      uniqueOrderSellerNames([
        item({ sellerName: 'PROGAS' }),
        item({ id: 'i2', sellerName: ' PROGAS ' }),
        item({ id: 'i3', sellerName: 'Otra' }),
        item({ id: 'i4', sellerName: null }),
      ]),
    ).toEqual(['PROGAS', 'Otra']);
  });

  it('orderSellerSummary: una tienda, multi y fallback', () => {
    setLocaleForTests('es');
    expect(orderSellerSummary(order())).toEqual({
      name: 'PROGAS',
      initial: 'P',
      multi: false,
    });
    expect(
      orderSellerSummary(
        order({
          items: [item({ sellerName: 'A' }), item({ id: 'i2', sellerName: 'B' })],
        }),
      ),
    ).toEqual({ name: '2 tiendas', initial: '2', multi: true });
    expect(orderSellerSummary(order({ items: [], subOrderCount: 3 }))).toEqual({
      name: '3 tiendas',
      initial: '3',
      multi: true,
    });
    expect(orderSellerSummary(order({ items: [] }))).toEqual({
      name: 'Tienda',
      initial: '?',
      multi: false,
    });
  });

  it('formatRelativeTime / formatOrderListTimestamp', () => {
    setLocaleForTests('es');
    const now = Date.parse('2026-12-12T12:00:00Z');
    expect(formatRelativeTime('2026-12-12T11:59:30Z', now)).toBe('Ahora');
    expect(formatRelativeTime('2026-12-12T11:40:00Z', now)).toBe('Hace 20 min');
    expect(formatRelativeTime('2026-12-11T12:00:00Z', now)).toBe('Hace 24 h');
    expect(formatRelativeTime('2026-11-25T12:00:00Z', now)).toBe('Hace 17 d');
    const stamp = formatOrderListTimestamp('2026-11-25T12:00:00Z', now);
    expect(stamp).toContain('·');
    expect(stamp).toContain('Hace 17 d');
  });

  it('paymentMethodBadgeLabel mapea TM / POS / cash', () => {
    setLocaleForTests('es');
    expect(paymentMethodBadgeLabel('TRANSFERMOVIL')).toBe('Transfermóvil');
    expect(paymentMethodBadgeLabel('POS')).toBe('POS en tienda');
    expect(paymentMethodBadgeLabel('EFECTIVO')).toBe('Efectivo');
    expect(paymentMethodBadgeLabel(null)).toBeNull();
  });

  it('orderPaymentNote y formatCardMoney', () => {
    setLocaleForTests('es');
    expect(orderPaymentNote(order())).toBeNull();
    expect(orderPaymentNote(order({ tmAwaitingStockReservation: true }))).toContain('stock');
    expect(
      orderPaymentNote(order({ expiresAt: '2026-12-12T18:00:00Z' }), {
        pendingResume: true,
        formatExpires: () => 'hoy',
      }),
    ).toContain('hoy');
    expect(formatCardMoney(51)).toBe('$51.00');
  });
});
