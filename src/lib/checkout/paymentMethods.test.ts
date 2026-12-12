import { paymentMethodToCreateOrderEnum, resolveAvailablePaymentMethods } from './paymentMethods';
import type { CartShopSeller, CartShopSellerBranch } from '../../api/shop';

function seller(partial: Partial<CartShopSeller>): CartShopSeller {
  return {
    id: 's1',
    name: 'Tienda',
    acceptsTransfermovilPayment: false,
    acceptsLaberintoPayment: false,
    acceptsPayAtPickup: false,
    acceptsEfectivo: false,
    acceptsZelle: false,
    branches: [],
    ...partial,
  };
}

function branch(partial: Partial<CartShopSellerBranch>): CartShopSellerBranch {
  return {
    id: 'b1',
    name: 'Sucursal',
    acceptsPayAtPickup: false,
    acceptsEfectivo: false,
    acceptsZelle: false,
    acceptsTransfermovilPayment: false,
    acceptsLaberintoPayment: false,
    ...partial,
  };
}

describe('checkout paymentMethods', () => {
  it('interseca flags de tienda (solo métodos comunes)', () => {
    const a = seller({ acceptsEfectivo: true, acceptsZelle: true, acceptsTransfermovilPayment: true });
    const b = seller({ acceptsEfectivo: true, acceptsZelle: false, acceptsTransfermovilPayment: true });
    expect(
      resolveAvailablePaymentMethods([
        { seller: a, deliveryMethod: 'SHIPPING' },
        { seller: b, deliveryMethod: 'SHIPPING' },
      ]),
    ).toEqual(['efectivo', 'transfermovil']);
  });

  it('oculta Transfermóvil si la tienda no lo acepta', () => {
    const store = seller({
      acceptsEfectivo: true,
      acceptsZelle: true,
      acceptsTransfermovilPayment: false,
    });
    expect(
      resolveAvailablePaymentMethods([{ seller: store, deliveryMethod: 'SHIPPING' }]),
    ).toEqual(['efectivo', 'zelle']);
  });

  it('sin seller no asume métodos (degrada seguro)', () => {
    expect(resolveAvailablePaymentMethods([{ deliveryMethod: 'PICKUP' }])).toEqual([]);
  });

  it('si un ítem no tiene seller, no ofrece métodos aunque otro sí', () => {
    const known = seller({ acceptsTransfermovilPayment: true, acceptsEfectivo: true });
    expect(
      resolveAvailablePaymentMethods([
        { seller: known, deliveryMethod: 'SHIPPING' },
        { deliveryMethod: 'SHIPPING' },
      ]),
    ).toEqual([]);
  });

  it('en PICKUP usa flags de sucursal sobre la tienda', () => {
    const store = seller({
      acceptsTransfermovilPayment: true,
      acceptsEfectivo: true,
      acceptsZelle: false,
    });
    const pickup = branch({
      acceptsTransfermovilPayment: false,
      acceptsEfectivo: true,
      acceptsPayAtPickup: true,
    });
    expect(
      resolveAvailablePaymentMethods([
        { seller: store, branch: pickup, deliveryMethod: 'PICKUP' },
      ]),
    ).toEqual(['efectivo', 'cash']);
  });

  it('en PICKUP, flag ausente en sucursal cae a la tienda', () => {
    const store = seller({
      acceptsTransfermovilPayment: true,
      acceptsEfectivo: true,
      acceptsZelle: true,
    });
    const pickup = branch({
      acceptsEfectivo: true,
      acceptsTransfermovilPayment: undefined,
      acceptsZelle: undefined,
    });
    expect(
      resolveAvailablePaymentMethods([
        { seller: store, branch: pickup, deliveryMethod: 'PICKUP' },
      ]),
    ).toEqual(['efectivo', 'zelle', 'transfermovil']);
  });

  it('mapea UI presencial al enum createOrder', () => {
    expect(paymentMethodToCreateOrderEnum('efectivo')).toBe('EFECTIVO');
    expect(paymentMethodToCreateOrderEnum('zelle')).toBe('ZELLE');
    expect(paymentMethodToCreateOrderEnum('cash')).toBe('CASH');
    expect(paymentMethodToCreateOrderEnum('transfermovil')).toBeNull();
  });
});
