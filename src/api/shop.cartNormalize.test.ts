import {
  CART_PRODUCT_FIELDS,
  CART_QUERIES,
  cartHasPaymentSellers,
  normalizeCartShop,
} from './shop';

describe('CART selection (Product null-safe)', () => {
  it('lean y checkout NO piden product.price (schema non-null + datos null abortan myCart)', () => {
    for (const frag of [
      CART_PRODUCT_FIELDS.lean,
      CART_PRODUCT_FIELDS.checkout,
      CART_PRODUCT_FIELDS.checkoutSellerOnly,
    ]) {
      expect(frag).not.toMatch(/^\s*price\s*$/m);
    }
    // CartItem.price (línea) sí se pide; Product.price no.
    expect(CART_QUERIES.myCartShop).toMatch(/items\s*\{[\s\S]*?\bprice\b/);
    expect(CART_QUERIES.myCartCheckout).toMatch(/items\s*\{[\s\S]*?\bprice\b/);
  });

  it('lean y checkout NO piden product.deliveryOptions ni shippingPrice (null aborta myCart)', () => {
    // Prod: "Cannot return null for non-nullable field Product.deliveryOptions|shippingPrice".
    // El coste se completa con enrichCartShippingFromCatalog vía product(id).
    for (const frag of [
      CART_PRODUCT_FIELDS.lean,
      CART_PRODUCT_FIELDS.checkout,
      CART_PRODUCT_FIELDS.checkoutSellerOnly,
    ]) {
      expect(frag).not.toMatch(/\bdeliveryOptions\b/);
      expect(frag).not.toMatch(/\bshippingPrice\b/);
    }
    expect(CART_QUERIES.myCartShop).not.toMatch(/\bdeliveryOptions\b/);
    expect(CART_QUERIES.myCartShop).not.toMatch(/\bshippingPrice\b/);
    expect(CART_QUERIES.myCartCheckout).not.toMatch(/\bdeliveryOptions\b/);
    expect(CART_QUERIES.myCartCheckout).not.toMatch(/\bshippingPrice\b/);
  });

  it('sí pide CartItem.expiresAt (countdown); Cart raíz solo id + items', () => {
    expect(CART_QUERIES.myCartShop).toMatch(/items\s*\{[\s\S]*?\bexpiresAt\b/);
    expect(CART_QUERIES.myCartCheckout).toMatch(/items\s*\{[\s\S]*?\bexpiresAt\b/);
    // Schema Cart no expone expiresAt; selection raíz = id + items { … expiresAt … }.
    const leanFlat = CART_QUERIES.myCartShop.replace(/\s+/g, ' ');
    expect(leanFlat).toMatch(/myCartShop \{ id items \{/);
    expect(leanFlat).not.toMatch(/myCartShop \{[^i]*expiresAt/);
  });

  it('checkout usa myCart (md GetMyCart), no myCartShop lean', () => {
    expect(CART_QUERIES.myCartCheckout).toMatch(/\bmyCart\s*\{/);
    expect(CART_QUERIES.myCartCheckout).not.toMatch(/\bmyCartShop\b/);
    expect(CART_QUERIES.myCartCheckoutSellerOnly).toMatch(/\bmyCart\s*\{/);
    expect(CART_QUERIES.myCartShopCheckoutSellerOnly).toMatch(/\bmyCartShop\s*\{/);
  });

  it('checkout pide flags de pago del seller; lean no (sin asumir aceptación)', () => {
    expect(CART_PRODUCT_FIELDS.checkout).toMatch(/seller\s*\{/);
    expect(CART_PRODUCT_FIELDS.checkout).toMatch(/\bacceptsTransfermovilPayment\b/);
    expect(CART_PRODUCT_FIELDS.checkout).toMatch(/\bacceptsEfectivo\b/);
    expect(CART_PRODUCT_FIELDS.checkout).toMatch(/\bacceptsZelle\b/);
    expect(CART_PRODUCT_FIELDS.checkout).toMatch(/\bacceptsLaberintoPayment\b/);
    expect(CART_PRODUCT_FIELDS.checkout).toMatch(/\bacceptsPayAtPickup\b/);
    expect(CART_PRODUCT_FIELDS.checkoutSellerOnly).toMatch(/\bacceptsEfectivo\b/);
    expect(CART_PRODUCT_FIELDS.checkoutSellerOnly).not.toMatch(/\bbranches\s*\{/);
    expect(CART_PRODUCT_FIELDS.lean).not.toMatch(/seller\s*\{/);
    expect(CART_QUERIES.myCartCheckout).toMatch(/\bacceptsTransfermovilPayment\b/);
  });
});

describe('normalizeCartShop', () => {
  it('tolera product.price null/ausente y usa price de línea o 0 (no tira el carrito)', () => {
    const cart = normalizeCartShop({
      id: 'c1',
      items: [
        {
          id: 'li1',
          quantity: 2,
          price: 15,
          product: { id: 'p1', title: 'Sin precio catálogo', price: null, images: [] },
        },
        {
          id: 'li2',
          quantity: 1,
          product: { id: 'p2', title: 'Sin ningún precio', images: [] },
        },
      ],
    });
    expect(cart.items).toHaveLength(2);
    expect(cart.items[0]).toMatchObject({
      id: 'li1',
      price: 15,
      // product.price null → fallback al price de línea
      product: { id: 'p1', price: 15 },
    });
    expect(cart.items[1].product.price).toBe(0);
    expect(cart.itemCount).toBe(3);
  });

  it('mapea myCartShop con items/product estándar (sin itemCount/total del servidor)', () => {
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
    // Sin total / sin expiresAt de ítem → opcionales ausentes.
    expect(cart.total).toBeNull();
    expect(cart.expiresAt).toBeUndefined();
  });

  it('normaliza expiresAt/price por ítem y deriva el expiresAt del carrito (mínimo)', () => {
    const cart = normalizeCartShop({
      id: 'c1',
      items: [
        {
          id: 'li1',
          quantity: 1,
          price: 12,
          expiresAt: '2030-01-01T00:10:00Z',
          product: {
            id: 'p1',
            title: 'Aceite',
            price: 10,
            images: [],
            dailyMaxQuantityPerUser: 3,
          },
        },
        {
          id: 'li2',
          quantity: 2,
          expiresAt: '2030-01-01T00:05:00Z',
          product: { id: 'p2', title: 'Arroz', price: 5, images: [] },
        },
      ],
    });
    expect(cart.items[0]).toMatchObject({
      id: 'li1',
      price: 12,
      expiresAt: '2030-01-01T00:10:00Z',
      product: { dailyMaxQuantityPerUser: 3 },
    });
    expect(cart.items[1].expiresAt).toBe('2030-01-01T00:05:00Z');
    // Countdown del drawer = reserva que caduca antes.
    expect(cart.expiresAt).toBe('2030-01-01T00:05:00Z');
  });

  it('normaliza seller/shippingPrice del selection checkout', () => {
    const cart = normalizeCartShop({
      id: 'c1',
      items: [
        {
          id: 'li1',
          quantity: 1,
          product: {
            id: 'p1',
            title: 'Generador',
            price: 380,
            shippingPrice: 5,
            images: [],
            seller: {
              id: 's1',
              name: 'The Box',
              acceptsEfectivo: true,
              acceptsZelle: true,
              acceptsTransfermovilPayment: false,
              acceptsLaberintoPayment: false,
              acceptsPayAtPickup: false,
              branches: [{ id: 'b1', name: 'Centro', acceptsEfectivo: true, acceptsZelle: true }],
            },
          },
        },
      ],
    });
    expect(cart.items[0].product.shippingPrice).toBe(5);
    expect(cart.items[0].product.seller).toMatchObject({
      id: 's1',
      name: 'The Box',
      acceptsEfectivo: true,
      acceptsZelle: true,
      acceptsTransfermovilPayment: false,
      acceptsLaberintoPayment: false,
    });
    // Flags omitidos en branch → undefined (caer a tienda en paymentMethods).
    expect(cart.items[0].product.seller?.branches[0]).toMatchObject({
      id: 'b1',
      acceptsEfectivo: true,
      acceptsZelle: true,
    });
    expect(cart.items[0].product.seller?.branches[0].acceptsTransfermovilPayment).toBeUndefined();
    expect(cartHasPaymentSellers(cart)).toBe(true);
  });

  it('cartHasPaymentSellers es false sin seller embebido', () => {
    const cart = normalizeCartShop({
      items: [{ id: 'li1', quantity: 1, product: { id: 'p1', title: 'A', images: [] } }],
    });
    expect(cartHasPaymentSellers(cart)).toBe(false);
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

  it('si el payload trae expiresAt/total legado sin fechas de ítem, los conserva', () => {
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

  it('prioriza expiresAt de ítems sobre legado a nivel Cart', () => {
    const cart = normalizeCartShop({
      expiresAt: '2030-06-01T00:00:00Z',
      items: [
        {
          id: 'li1',
          quantity: 1,
          expiresAt: '2030-01-01T00:00:00Z',
          product: { id: 'p1', title: 'A', price: 1, images: [] },
        },
      ],
    });
    expect(cart.expiresAt).toBe('2030-01-01T00:00:00Z');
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
