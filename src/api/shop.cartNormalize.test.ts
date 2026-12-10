import { normalizeCartShop } from './shop';

describe('normalizeCartShop', () => {
  it('mapea myCartShop con items/product estándar (sin itemCount/expiresAt/total del servidor)', () => {
    const cart = normalizeCartShop({
      id: 'c1',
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
    // Schema Cart no tiene itemCount: se deriva de sum(quantity).
    expect(cart.itemCount).toBe(2);
    // Sin total/expiresAt en payload GraphQL → opcionales ausentes (UI tolera / suma líneas).
    expect(cart.total).toBeNull();
    expect(cart.expiresAt).toBeUndefined();
  });

  it('tolera product sin code (selection set de cart no lo pide)', () => {
    const cart = normalizeCartShop({
      id: 'c1',
      items: [
        {
          id: 'li1',
          quantity: 1,
          product: { id: 'p-null-code', title: 'Sin SKU', price: 4, images: [] },
        },
      ],
    });
    expect(cart.items[0].product).toMatchObject({
      id: 'p-null-code',
      title: 'Sin SKU',
      code: undefined,
    });
  });

  it('si faltan title y code, usa id como título de línea', () => {
    const cart = normalizeCartShop({
      items: [{ id: 'li1', quantity: 1, product: { id: 'pid-only', price: 1, images: [] } }],
    });
    expect(cart.items[0].product.title).toBe('pid-only');
  });

  it('si el payload trae expiresAt/total legado, los conserva', () => {
    const cart = normalizeCartShop({
      id: 'c1',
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
    expect(cart.total).toBe(20);
    expect(cart.expiresAt).toBe('2030-01-01T00:00:00Z');
    expect(cart.itemCount).toBe(2);
  });

  it('acepta alias cartItems + cartItemId + quantity string', () => {
    const cart = normalizeCartShop({
      cartItems: [{ cartItemId: 'ci9', quantity: '3', productId: 'p9', title: 'Arroz', price: '5' }],
    });
    expect(cart.items).toHaveLength(1);
    expect(cart.items[0]).toMatchObject({
      id: 'ci9',
      quantity: 3,
      product: { id: 'p9', title: 'Arroz', price: 5 },
    });
    expect(cart.itemCount).toBe(3);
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

  it('suma cantidades de varias líneas para itemCount', () => {
    const cart = normalizeCartShop({
      items: [
        { id: 'a', quantity: 2, product: { id: 'p1', title: 'A', price: 1, images: [] } },
        { id: 'b', quantity: 3, product: { id: 'p2', title: 'B', price: 2, images: [] } },
      ],
    });
    expect(cart.itemCount).toBe(5);
  });

  it('si el payload trae itemCount legado, lo usa', () => {
    const cart = normalizeCartShop({
      itemCount: 9,
      items: [{ id: 'a', quantity: 1, product: { id: 'p1', title: 'A', price: 1, images: [] } }],
    });
    expect(cart.itemCount).toBe(9);
  });

  it('no inventa líneas si el payload viene vacío', () => {
    expect(normalizeCartShop(null).items).toEqual([]);
    expect(normalizeCartShop(null).itemCount).toBe(0);
    expect(normalizeCartShop({}).items).toEqual([]);
    expect(normalizeCartShop({ items: null }).items).toEqual([]);
  });
});
