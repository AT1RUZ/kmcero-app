import {
  availableDeliveryOptions,
  buildItemDeliveryMethods,
  defaultDeliveryOption,
  toApiDeliveryMethod,
} from './delivery';

describe('checkout delivery', () => {
  it('mapea DELIVERY del catálogo a SHIPPING en UI/API', () => {
    expect(availableDeliveryOptions(['DELIVERY', 'PICKUP'])).toEqual(['SHIPPING', 'PICKUP']);
    expect(defaultDeliveryOption(['DELIVERY'])).toBe('SHIPPING');
    expect(toApiDeliveryMethod('SHIPPING')).toBe('SHIPPING');
  });

  it('arma itemDeliveryMethods con branchId solo en PICKUP', () => {
    expect(
      buildItemDeliveryMethods([
        { productId: 'p1', deliveryMethod: 'SHIPPING' },
        { productId: 'p2', deliveryMethod: 'PICKUP', branchId: 'b1' },
      ]),
    ).toEqual([
      { productId: 'p1', deliveryMethod: 'SHIPPING' },
      { productId: 'p2', deliveryMethod: 'PICKUP', branchId: 'b1' },
    ]);
  });
});
