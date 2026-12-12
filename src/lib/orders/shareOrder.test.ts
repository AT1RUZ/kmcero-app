import { Share } from 'react-native';
import type { BuyerOrder } from '../../api/orders';
import {
  buildOrderReceiptText,
  firstOrderPickupPin,
  isOrderPrintAvailable,
  orderDispatcherQrValue,
  orderHasPickupPin,
  orderHasPickupQrData,
  orderPickupQrValue,
  printOrderReceipt,
  type OrderShareLabels,
} from './shareOrder';

const labels: OrderShareLabels = {
  title: 'Receipt',
  status: 'Status',
  payment: 'Payment',
  method: 'Method',
  subtotal: 'Subtotal',
  shippingCost: 'Shipping',
  total: 'Total',
  date: 'Date',
  paidAt: 'Paid',
  cancelledAt: 'Cancelled',
  cancelReason: 'Reason',
  shipping: 'Ship to',
  items: 'Items',
  pickupPin: (pin) => `PIN: ${pin}`,
  itemLine: (qty, price) => `${qty} x ${price}`,
  transfermovil: 'Transfermóvil',
};

function order(partial: Partial<BuyerOrder> = {}): BuyerOrder {
  return {
    id: 'o1',
    orderNumber: 'KM-42',
    status: 'CONFIRMED',
    paymentStatus: 'COMPLETED',
    paymentMethod: 'TRANSFERMOVIL',
    total: 25.5,
    subtotal: 20,
    shippingCost: 5.5,
    createdAt: '2026-12-04T11:00:00Z',
    expiresAt: null,
    paidAt: '2026-12-04T11:05:00Z',
    cancelledAt: null,
    cancellationReason: null,
    shipping: {
      name: 'Ana',
      address: 'Calle 1',
      city: 'La Habana',
      state: 'HAB',
      zip: null,
      country: 'CU',
      phone: '+5350000000',
    },
    tmAwaitingStockReservation: false,
    items: [
      {
        id: 'i1',
        quantity: 2,
        unitPrice: 10,
        deliveryMethod: 'PICKUP',
        pickupPin: '9988',
        pickupPinExpiresAt: null,
        pickupPinExpirationLabel: null,
        productId: 'p1',
        title: 'Aceite',
        image: null,
      },
    ],
    subOrderCount: 0,
    ...partial,
  };
}

describe('shareOrder', () => {
  it('buildOrderReceiptText incluye número, totales, shipping e ítems', () => {
    const text = buildOrderReceiptText(order(), labels);
    expect(text).toContain('Receipt');
    expect(text).toContain('KM-42');
    expect(text).toContain('Transfermóvil');
    expect(text).toContain('Aceite');
    expect(text).toContain('PIN: 9988');
    expect(text).toContain('Calle 1');
    expect(text).toContain('$25.50');
  });

  it('orderPickupQrValue / firstOrderPickupPin leen PIN de API', () => {
    expect(orderPickupQrValue(' 1234 ')).toBe('1234');
    expect(orderPickupQrValue('')).toBeNull();
    expect(orderPickupQrValue(null)).toBeNull();
    expect(firstOrderPickupPin(order())).toBe('9988');
    expect(orderHasPickupPin(order({ items: [] }))).toBe(false);
    expect(orderHasPickupQrData(order({ items: [] }))).toBe(false);
  });

  it('orderDispatcherQrValue usa orderNumber (paridad web), no el PIN', () => {
    expect(orderDispatcherQrValue(order())).toBe('KM-42');
    expect(
      orderDispatcherQrValue(
        order({
          items: [
            {
              id: 'i1',
              quantity: 1,
              unitPrice: 10,
              deliveryMethod: 'SHIPPING',
              pickupPin: null,
              pickupPinExpiresAt: null,
              pickupPinExpirationLabel: null,
              productId: 'p1',
              title: 'X',
              image: null,
            },
          ],
        }),
      ),
    ).toBeNull();
    expect(
      orderDispatcherQrValue(
        order({
          items: [
            {
              id: 'i1',
              quantity: 1,
              unitPrice: 10,
              deliveryMethod: 'PICKUP',
              pickupPin: null,
              pickupPinExpiresAt: null,
              pickupPinExpirationLabel: null,
              productId: 'p1',
              title: 'X',
              image: null,
            },
          ],
        }),
      ),
    ).toBe('KM-42');
  });

  it('print sin expo-print cae a Share nativo (P7.2)', async () => {
    expect(isOrderPrintAvailable()).toBe(false);
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
      activityType: undefined,
    });
    const result = await printOrderReceipt(order(), labels);
    expect(result).toEqual({ ok: true, via: 'share' });
    expect(shareSpy).toHaveBeenCalled();
    shareSpy.mockRestore();
  });
});
