import { computeCheckoutTotals } from './totals';

describe('computeCheckoutTotals', () => {
  it('suma subtotal y envío solo en líneas SHIPPING', () => {
    expect(
      computeCheckoutTotals([
        { quantity: 2, unitPrice: 10, shippingPrice: 5, deliveryMethod: 'SHIPPING' },
        { quantity: 1, unitPrice: 7, shippingPrice: 3, deliveryMethod: 'PICKUP' },
      ]),
    ).toEqual({ subtotal: 27, shipping: 5, tax: 0, total: 32 });
  });

  it('respeta overrides de servidor', () => {
    expect(
      computeCheckoutTotals([{ quantity: 1, unitPrice: 10, deliveryMethod: 'SHIPPING' }], {
        tax: 1.5,
        shippingOverride: 2,
        totalOverride: 99,
      }),
    ).toEqual({ subtotal: 10, shipping: 2, tax: 1.5, total: 99 });
  });
});
