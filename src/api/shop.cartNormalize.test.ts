import { normalizeCartShop } from './shop';

describe('normalizeCartShop', () => {
  it('mapea myCartShop con items/product estándar', () => {
    const cart = normalizeCartShop({
      id: 'c1',
      itemCount: 2,
      total: 20,
      expiresAt: '2030-01-01T00:00:00Z',
      items: [
        {
          id: 'li1',
          quantity: 2,
          product: { id: 'p1', title: 'Aceite', price: 10, images: ['/a.jpg'] },
        },
      ],
    });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]).toMatchObject({
      id: 'li1',
      quantity: 2,
      product: { id: 'p1', title: 'Aceite', price: 10 },
    });
    expect(cart.itemCount).toBe(2);
    expect(cart.total).toBe(20);
  });

  it('acepta alias cartItems + cartItemId + quantity string', () => {
    const cart = normalizeCartShop({
      itemCount: '1',
      cartItems: [{ cartItemId: 'ci9', quantity: '3', productId: 'p9', title: 'Arroz', price: '5' }],
    });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]).toMatchObject({
      id: 'ci9',
      quantity: 3,
      product: { id: 'p9', title: 'Arroz', price: 5 },
    });
    expect(cart.itemCount).toBe(1);
  });

  it('acepta lines con productSnapshot', () => {
    const cart = normalizeCartShop({
      lines: [
        {
          id: 'l1',
          quantity: 1,
          productSnapshot: { id: 'p2', name: 'Leche', price: 3, images: [] },
        },
      ],
    });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0].product.title).toBe('Leche');
    expect(cart.itemCount).toBe(1);
  });

  it('no inventa líneas si el payload viene vacío', () => {
    expect(normalizeCartShop(null).items).toEqual([]);
    expect(normalizeCartShop({}).items).toEqual([]);
    expect(normalizeCartShop({ items: null }).items).toEqual([]);
  });
});
