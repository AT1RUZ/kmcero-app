import { apiErrorFromGraphql, createApiError } from './errors';

const mockGraphqlRequest = jest.fn();
jest.mock('./graphqlClient', () => ({
  graphqlRequest: (...args: unknown[]) => mockGraphqlRequest(...args),
}));

import {
  canCancelOrder,
  canResumeTransfermovilPayment,
  cancelOrder,
  DEFAULT_CANCEL_ORDER_REASON,
  enrichBuyerOrderPickupPins,
  fetchMyOrders,
  fetchOrder,
  fetchOrderRefundEligibility,
  getOrderListSelectionLevelForTests,
  isOrderPaid,
  isTransfermovilMethod,
  mergeOrderPages,
  nextOrderSelectionLevel,
  normalizeOrder,
  normalizeRefundEligibility,
  orderEligibleForPickupPinEnrichment,
  ORDER_DETAIL_SELECTION_LEVELS,
  ORDER_SELECTION_LEVELS,
  requestOrderRefund,
  resetOrderSelectionLevelForTests,
  resolveOrderItemsWithPickupPins,
  type BuyerOrder,
  type BuyerOrderItem,
} from './orders';
import { orderHasPickupQrData } from '../lib/orders/shareOrder';

const NOW = Date.parse('2026-12-04T12:00:00Z');

function order(partial: Partial<BuyerOrder> = {}): BuyerOrder {
  return {
    id: 'o1',
    orderNumber: 'KM-1',
    status: 'PENDING',
    paymentStatus: 'PENDING',
    paymentMethod: 'TRANSFERMOVIL',
    total: 10,
    subtotal: null,
    shippingCost: null,
    createdAt: '2026-12-04T11:00:00Z',
    expiresAt: '2026-12-04T12:30:00Z',
    paidAt: null,
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    cancellationReason: null,
    trackingNumber: null,
    carrier: null,
    shipping: null,
    tmAwaitingStockReservation: false,
    items: [],
    subOrderCount: 0,
    fulfillments: [
      {
        id: 'o1',
        orderNumber: 'KM-1',
        status: 'PENDING',
        trackingNumber: null,
        carrier: null,
      },
    ],
    ...partial,
  };
}

describe('ORDER_SELECTION_LEVELS (QR / subOrders)', () => {
  it('niveles con PIN: expiry en los primeros; seller se quita antes que subOrders', () => {
    expect(ORDER_SELECTION_LEVELS[0]).toContain('pickupPinExpiresAt');
    expect(ORDER_SELECTION_LEVELS[0]).toContain('seller');
    expect(ORDER_SELECTION_LEVELS[0]).toContain('subOrders');
    // Tras quitar seller, subOrders (y PINs multi-seller) siguen disponibles.
    expect(ORDER_SELECTION_LEVELS[1]).not.toContain('seller');
    expect(ORDER_SELECTION_LEVELS[1]).toContain('subOrders');
    expect(ORDER_SELECTION_LEVELS[1]).toContain('pickupPin');
    expect(ORDER_SELECTION_LEVELS[1]).toContain('pickupPinExpiresAt');
    // Nivel 2: ítems básicos CON subOrders (antes de soltar subOrders).
    expect(ORDER_SELECTION_LEVELS[2]).toContain('subOrders');
    expect(ORDER_SELECTION_LEVELS[2]).not.toContain('pickupPinExpiresAt');
    expect(ORDER_SELECTION_LEVELS.findIndex((s) => !s.includes('subOrders'))).toBe(3);
    // QR necesita orderNumber + selectedDeliveryMethod; PIN es sección aparte.
    for (const sel of ORDER_SELECTION_LEVELS) {
      expect(sel).toContain('orderNumber');
      expect(sel).toContain('selectedDeliveryMethod');
      expect(sel).toContain('pickupPin');
      expect(sel).toContain('items');
    }
  });

  it('nextOrderSelectionLevel salta seller/expiry sin soltar subOrders', () => {
    const sellerErr = apiErrorFromGraphql({
      message: 'Cannot query field "seller" on type "Product".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    expect(nextOrderSelectionLevel(ORDER_SELECTION_LEVELS, 0, sellerErr)).toBe(1);
    expect(ORDER_SELECTION_LEVELS[1]).toContain('subOrders');

    const expiryErr = apiErrorFromGraphql({
      message: 'Cannot query field "pickupPinExpiresAt" on type "OrderItem".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    expect(nextOrderSelectionLevel(ORDER_SELECTION_LEVELS, 0, expiryErr)).toBe(2);
    expect(ORDER_SELECTION_LEVELS[2]).toContain('subOrders');
    expect(ORDER_SELECTION_LEVELS[2]).toContain('pickupPin');
  });
});

describe('normalizeOrder', () => {
  it('descarta nodos sin id u orderNumber', () => {
    expect(normalizeOrder(null)).toBeNull();
    expect(normalizeOrder({ id: 'x' })).toBeNull();
  });

  it('acepta id numérico en pedido e ítems (no pierde PINs)', () => {
    const o = normalizeOrder({
      id: 42,
      orderNumber: 'KM-42',
      status: 'DELIVERED',
      items: [{ id: 7, quantity: 1, pickupPin: '5566', product: { title: 'Gas' } }],
    });
    expect(o?.id).toBe('42');
    expect(o?.items[0]).toMatchObject({ id: '7', pickupPin: '5566' });
  });

  it('toma ítems de sub-pedidos si el raíz no trae', () => {
    const o = normalizeOrder({
      id: 'r1',
      orderNumber: 'KM-R',
      total: 30,
      items: [],
      subOrders: [
        { id: 's1', items: [{ id: 'i1', quantity: 2, priceAtPurchase: 5, product: { id: 'p1', title: 'Aceite', images: ['/a.jpg'], seller: { name: 'PROGAS' } } }] },
        { id: 's2', items: [{ id: 'i2', quantity: 1, product: { title: 'Arroz', seller: { name: 'Otra' } } }] },
      ],
    });
    expect(o?.subOrderCount).toBe(2);
    expect(o?.items.map((i) => i.title)).toEqual(['Aceite', 'Arroz']);
    expect(o?.items[0]).toMatchObject({ quantity: 2, unitPrice: 5, image: '/a.jpg', sellerName: 'PROGAS' });
    expect(o?.items[1]).toMatchObject({ sellerName: 'Otra' });
    expect(o?.status).toBeNull();
  });

  it('normaliza shipping y fechas de detalle', () => {
    const o = normalizeOrder({
      id: 'd1',
      orderNumber: 'KM-D',
      shippingName: 'Ana',
      shippingAddress: 'Calle 1',
      shippingCity: 'Habana',
      shippingZipCode: '10400',
      shippingPhone: '51234567',
      shippingIdentityCard: '03020183061',
      paidAt: '2026-12-04T11:30:00Z',
      shippedAt: '2026-12-05T10:00:00Z',
      trackingNumber: 'TRK-1',
      carrier: 'CubanPost',
      tmAwaitingStockReservation: true,
      items: [
        {
          id: 'i1',
          quantity: 1,
          pickupPin: '9988',
          pickupPinExpiresAt: '2026-12-05T12:00:00Z',
          product: { title: 'Gas' },
        },
      ],
    });
    expect(o?.shipping).toMatchObject({
      name: 'Ana',
      address: 'Calle 1',
      city: 'Habana',
      zip: '10400',
      phone: '51234567',
      identityCard: '03020183061',
    });
    expect(o?.paidAt).toBe('2026-12-04T11:30:00Z');
    expect(o?.shippedAt).toBe('2026-12-05T10:00:00Z');
    expect(o?.trackingNumber).toBe('TRK-1');
    expect(o?.carrier).toBe('CubanPost');
    expect(o?.fulfillments[0]).toMatchObject({
      orderNumber: 'KM-D',
      trackingNumber: 'TRK-1',
      carrier: 'CubanPost',
    });
    expect(o?.tmAwaitingStockReservation).toBe(true);
    expect(o?.items[0]).toMatchObject({ pickupPin: '9988', pickupPinExpiresAt: '2026-12-05T12:00:00Z' });
  });

  it('pedido detalle usa shippingZipCode (no shippingZip) en el selection set', () => {
    expect(ORDER_DETAIL_SELECTION_LEVELS[0]).toContain('shippingZipCode');
    expect(ORDER_DETAIL_SELECTION_LEVELS[0]).not.toMatch(/\bshippingZip\b/);
    expect(ORDER_DETAIL_SELECTION_LEVELS[0]).toContain('trackingNumber');
    // Nivel intermedio conserva shipping si falla tracking.
    expect(ORDER_DETAIL_SELECTION_LEVELS[1]).toContain('shippingName');
    expect(ORDER_DETAIL_SELECTION_LEVELS[1]).not.toContain('trackingNumber');
  });

  it('acepta pickupPin numérico y lo normaliza a string', () => {
    const o = normalizeOrder({
      id: 'd2',
      orderNumber: 'KM-N',
      items: [{ id: 'i1', quantity: 1, pickupPin: 9988, product: { title: 'Gas' } }],
    });
    expect(o?.items[0]?.pickupPin).toBe('9988');
  });

  it('acepta alias pin / pickupCode si el schema no usa pickupPin', () => {
    const o = normalizeOrder({
      id: 'o1',
      orderNumber: 'KM-ALIAS',
      items: [{ id: 'i1', quantity: 1, pin: '4455', product: { title: 'Gas' } }],
    });
    expect(o?.items[0]?.pickupPin).toBe('4455');
    const o2 = normalizeOrder({
      id: 'o2',
      orderNumber: 'KM-CODE',
      items: [{ id: 'i2', quantity: 1, pickupCode: 7788, product: { title: 'Gas' } }],
    });
    expect(o2?.items[0]?.pickupPin).toBe('7788');
  });

  it('toma PIN de subOrders cuando el raíz trae ítems sin PIN', () => {
    const o = normalizeOrder({
      id: 'r1',
      orderNumber: 'KM-ROOT',
      items: [{ id: 'i-root', quantity: 1, product: { title: 'Raíz sin pin' } }],
      subOrders: [
        {
          id: 's1',
          items: [{ id: 'i-sub', quantity: 1, pickupPin: '4455', product: { title: 'Sub con pin' } }],
        },
      ],
    });
    expect(o?.items.some((i) => i.pickupPin === '4455')).toBe(true);
  });

  it('enrich por id: root sin PIN + subOrder mismo id con PIN', () => {
    const o = normalizeOrder({
      id: 'r2',
      orderNumber: 'KM-ENR',
      items: [{ id: 'same', quantity: 1, product: { title: 'Producto' } }],
      subOrders: [
        {
          id: 's1',
          items: [
            {
              id: 'same',
              quantity: 1,
              pickupPin: '1122',
              pickupPinExpiresAt: '2026-12-06T00:00:00Z',
              product: { title: 'Producto' },
            },
          ],
        },
      ],
    });
    expect(o?.items).toHaveLength(1);
    expect(o?.items[0]).toMatchObject({
      id: 'same',
      pickupPin: '1122',
      pickupPinExpiresAt: '2026-12-06T00:00:00Z',
      title: 'Producto',
    });
  });

  it('payload multi-seller realista (web): root sin PIN + subOrders con PINs/PICKUP → orderHasPickupQrData', () => {
    // Shape típico buyer multi-seller: raíz agrega líneas; PIN vive en cada subOrder.
    const raw = {
      id: 'root-ms-1',
      orderNumber: 'KM-77821',
      status: 'DELIVERED',
      paymentStatus: 'COMPLETED',
      paymentMethod: 'TRANSFERMOVIL',
      total: 125.5,
      createdAt: '2025-11-12T10:00:00Z',
      paidAt: '2025-11-12T10:05:00Z',
      tmAwaitingStockReservation: false,
      items: [
        {
          id: 'line-gas',
          quantity: 1,
          priceAtPurchase: 51,
          selectedDeliveryMethod: 'PICKUP',
          product: { id: 'p-gas', title: 'Gas licuado', images: ['/gas.jpg'] },
        },
        {
          id: 'line-oil',
          quantity: 2,
          priceAtPurchase: 37.25,
          selectedDeliveryMethod: 'PICKUP',
          product: { id: 'p-oil', title: 'Aceite', images: [] },
        },
      ],
      subOrders: [
        {
          id: 'sub-progas',
          orderNumber: 'KM-77821-A',
          status: 'DELIVERED',
          paymentStatus: 'COMPLETED',
          items: [
            {
              id: 'line-gas',
              quantity: 1,
              priceAtPurchase: 51,
              selectedDeliveryMethod: 'PICKUP',
              pickupPin: 3344,
              pickupPinExpiresAt: '2025-11-20T00:00:00Z',
              pickupPinExpirationLabel: null,
              product: {
                id: 'p-gas',
                title: 'Gas licuado',
                images: ['/gas.jpg'],
                seller: { name: 'PROGAS' },
              },
            },
          ],
        },
        {
          id: 'sub-clasica',
          orderNumber: 'KM-77821-B',
          status: 'DELIVERED',
          paymentStatus: 'COMPLETED',
          items: [
            {
              id: 'line-oil',
              quantity: 2,
              priceAtPurchase: 37.25,
              selectedDeliveryMethod: 'PICKUP',
              pickupPin: '5566',
              pickupPinExpiresAt: '2025-11-20T00:00:00Z',
              product: {
                id: 'p-oil',
                title: 'Aceite',
                images: [],
                seller: { name: 'Clásica' },
              },
            },
          ],
        },
      ],
    };
    const o = normalizeOrder(raw);
    expect(o).not.toBeNull();
    expect(o!.subOrderCount).toBe(2);
    expect(o!.items.map((i) => i.pickupPin).sort()).toEqual(['3344', '5566']);
    expect(orderHasPickupQrData(o!)).toBe(true);
  });
});

describe('resolveOrderItemsWithPickupPins', () => {
  const base = (partial: Partial<BuyerOrderItem>): BuyerOrderItem => ({
    id: 'i1',
    quantity: 1,
    unitPrice: null,
    deliveryMethod: null,
    pickupPin: null,
    pickupPinExpiresAt: null,
    pickupPinExpirationLabel: null,
    productId: null,
    title: 'X',
    image: null,
    sellerName: null,
    ...partial,
  });

  it('prioriza sub-ítems con PIN si el raíz no tiene', () => {
    const merged = resolveOrderItemsWithPickupPins(
      [base({ id: 'a', title: 'Root' })],
      [base({ id: 'b', title: 'Sub', pickupPin: '9999' })],
    );
    expect(merged.map((i) => i.pickupPin)).toContain('9999');
  });

  it('no descarta PINs de subOrders aunque el raíz ya tenga uno', () => {
    const merged = resolveOrderItemsWithPickupPins(
      [base({ id: 'a', title: 'Root A', pickupPin: '1111' }), base({ id: 'b', title: 'Root B' })],
      [base({ id: 'b', title: 'Sub B', pickupPin: '2222' }), base({ id: 'c', title: 'Sub C', pickupPin: '3333' })],
    );
    expect(merged.map((i) => i.pickupPin).filter(Boolean).sort()).toEqual(['1111', '2222', '3333']);
  });
});

describe('normalizeRefundEligibility', () => {
  it('acepta boolean, objeto y vacío', () => {
    expect(normalizeRefundEligibility(true)).toEqual({
      eligible: true,
      reason: null,
      eligibleUntil: null,
      amount: null,
    });
    expect(normalizeRefundEligibility({ eligible: true, amount: 12.5, eligibleUntil: '2026-12-05T00:00:00Z' })).toEqual({
      eligible: true,
      reason: null,
      eligibleUntil: '2026-12-05T00:00:00Z',
      amount: 12.5,
    });
    expect(normalizeRefundEligibility({ isEligible: false, message: 'fuera de plazo' }).reason).toBe('fuera de plazo');
    expect(normalizeRefundEligibility(null).eligible).toBe(false);
  });
});

describe('reglas de UI', () => {
  it('detecta Transfermóvil con variantes de nombre', () => {
    expect(isTransfermovilMethod('TRANSFERMOVIL')).toBe(true);
    expect(isTransfermovilMethod('transfer_movil')).toBe(true);
    expect(isTransfermovilMethod('TM')).toBe(true);
    expect(isTransfermovilMethod('CASH')).toBe(false);
    expect(isTransfermovilMethod(null)).toBe(false);
  });

  it('solo ofrece retomar pagos TM pendientes, abiertos y no vencidos', () => {
    expect(canResumeTransfermovilPayment(order(), NOW)).toBe(true);
    expect(canResumeTransfermovilPayment(order({ expiresAt: null }), NOW)).toBe(true);
    expect(canResumeTransfermovilPayment(order({ paymentMethod: 'EFECTIVO' }), NOW)).toBe(false);
    expect(canResumeTransfermovilPayment(order({ paymentStatus: 'COMPLETED' }), NOW)).toBe(false);
    expect(canResumeTransfermovilPayment(order({ status: 'CANCELLED' }), NOW)).toBe(false);
    expect(canResumeTransfermovilPayment(order({ expiresAt: '2026-12-04T11:59:00Z' }), NOW)).toBe(false);
  });

  it('isOrderPaid acepta COMPLETED y PAID', () => {
    expect(isOrderPaid({ paymentStatus: 'COMPLETED' })).toBe(true);
    expect(isOrderPaid({ paymentStatus: 'paid' })).toBe(true);
    expect(isOrderPaid({ paymentStatus: 'PENDING' })).toBe(false);
  });

  it('mergeOrderPages no duplica pedidos entre páginas', () => {
    const a = order({ id: 'a' });
    const b = order({ id: 'b' });
    expect(mergeOrderPages([[a, b], [b, order({ id: 'c' })]]).map((o) => o.id)).toEqual(['a', 'b', 'c']);
    expect(mergeOrderPages(undefined)).toEqual([]);
  });

  it('canCancelOrder oculta estados terminales', () => {
    expect(canCancelOrder(order())).toBe(true);
    expect(canCancelOrder(order({ status: 'CANCELLED' }))).toBe(false);
    expect(canCancelOrder(order({ status: 'DELIVERED' }))).toBe(false);
    expect(canCancelOrder(order({ status: 'REFUNDED' }))).toBe(false);
  });
});

describe('fetchMyOrders', () => {
  beforeEach(() => {
    mockGraphqlRequest.mockReset();
    resetOrderSelectionLevelForTests();
  });

  it('pide myOrders con Bearer, paginación, PIN/expiry (paridad web) y banner TM', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ myOrders: [{ id: 'o1', orderNumber: 'KM-1' }, { id: 'bad' }] });
    const list = await fetchMyOrders({ limit: 20, offset: 40 });
    expect(list.map((o) => o.orderNumber)).toEqual(['KM-1']);
    const call = mockGraphqlRequest.mock.calls[0][0];
    expect(call).toMatchObject({ operationName: 'MyOrders', withAuth: true, variables: { limit: 20, offset: 40 } });
    expect(call.query).toContain('subOrders');
    expect(call.query).toContain('tmAwaitingStockReservation');
    expect(call.query).toContain('pickupPin');
    expect(call.query).toContain('pickupPinExpiresAt');
    expect(call.query).toContain('pickupPinExpirationLabel');
  });

  it('si la API ignora limit, recorta a la página pedida (safety net)', async () => {
    const many = Array.from({ length: 14 }, (_, i) => ({
      id: `o${i}`,
      orderNumber: `KM-${i}`,
    }));
    mockGraphqlRequest.mockResolvedValueOnce({ myOrders: many });
    const list = await fetchMyOrders({ limit: 4, offset: 0 });
    expect(list.map((o) => o.orderNumber)).toEqual(['KM-0', 'KM-1', 'KM-2', 'KM-3']);
    expect(mockGraphqlRequest.mock.calls[0][0].variables).toEqual({ limit: 4, offset: 0 });
  });

  it('al rechazar seller degrada a nivel CON subOrders (no pierde PINs multi-seller)', async () => {
    const schemaErr = apiErrorFromGraphql({
      message: 'Cannot query field "seller" on type "Product".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    mockGraphqlRequest.mockRejectedValueOnce(schemaErr).mockResolvedValueOnce({
      myOrders: [
        {
          id: 'r1',
          orderNumber: 'KM-MS',
          status: 'DELIVERED',
          items: [{ id: 'i-root', quantity: 1, product: { title: 'Raíz' } }],
          subOrders: [
            {
              id: 's1',
              items: [{ id: 'i-sub', quantity: 1, pickupPin: '7788', product: { title: 'Sub' } }],
            },
          ],
        },
      ],
    });
    const list = await fetchMyOrders();
    expect(list[0]?.items.some((i) => i.pickupPin === '7788')).toBe(true);
    const queries = mockGraphqlRequest.mock.calls.map((c) => c[0].query as string);
    expect(queries[0]).toContain('seller');
    expect(queries[1]).toContain('subOrders');
    expect(queries[1]).not.toContain('seller');
  });

  it('degrada el selection set si el schema rechaza un campo y lo recuerda', async () => {
    const schemaErr = apiErrorFromGraphql({
      message: 'Cannot query field "subOrders" on type "Order".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    // Niveles 0–2 incluyen subOrders; el primero sin subOrders es el 3.
    const firstWithoutSub = ORDER_SELECTION_LEVELS.findIndex((s) => !s.includes('subOrders'));
    expect(firstWithoutSub).toBe(3);
    mockGraphqlRequest.mockRejectedValueOnce(schemaErr).mockResolvedValueOnce({ myOrders: [] });
    await fetchMyOrders();
    expect(getOrderListSelectionLevelForTests()).toBe(firstWithoutSub);
    mockGraphqlRequest.mockResolvedValueOnce({ myOrders: [] });
    await fetchMyOrders();
    const queries = mockGraphqlRequest.mock.calls.map((c) => c[0].query as string);
    expect(queries[0]).toContain('subOrders');
    expect(queries[1]).not.toContain('subOrders');
    expect(queries[2]).not.toContain('subOrders');
  });

  it('si expiry falla, salta a nivel con subOrders y pickupPin (no pierde QR multi-seller)', async () => {
    const schemaErr = apiErrorFromGraphql({
      message: 'Cannot query field "pickupPinExpiresAt" on type "OrderItem".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    mockGraphqlRequest.mockRejectedValueOnce(schemaErr).mockResolvedValueOnce({
      myOrders: [
        {
          id: 'r1',
          orderNumber: 'KM-EXP',
          items: [{ id: 'i-root', quantity: 1, product: { title: 'Raíz' } }],
          subOrders: [
            {
              id: 's1',
              items: [{ id: 'i-sub', quantity: 1, pickupPin: '9900', product: { title: 'Sub' } }],
            },
          ],
        },
      ],
    });
    const list = await fetchMyOrders();
    expect(list[0]?.items.some((i) => i.pickupPin === '9900')).toBe(true);
    expect(mockGraphqlRequest.mock.calls[1][0].query).toContain('subOrders');
    expect(mockGraphqlRequest.mock.calls[1][0].query).toContain('pickupPin');
    expect(mockGraphqlRequest.mock.calls[1][0].query).not.toContain('pickupPinExpiresAt');
  });

  it('no degrada ante errores que no son de schema', async () => {
    mockGraphqlRequest.mockRejectedValueOnce(createApiError('NETWORK_ERROR', 'red'));
    await expect(fetchMyOrders()).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(1);
  });

  it('si ni el nivel mínimo valida, propaga el error', async () => {
    const schemaErr = apiErrorFromGraphql({
      message: 'Cannot query field "myOrders" on type "Query".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    mockGraphqlRequest.mockRejectedValue(schemaErr);
    await expect(fetchMyOrders()).rejects.toBe(schemaErr);
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(ORDER_SELECTION_LEVELS.length);
  });

  it('si listado paid/delivered llega sin PIN, enriquece con order(id)', async () => {
    mockGraphqlRequest
      .mockResolvedValueOnce({
        myOrders: [
          {
            id: 'o-paid',
            orderNumber: 'KM-PAID',
            status: 'DELIVERED',
            paymentStatus: 'COMPLETED',
            items: [
              {
                id: 'i1',
                quantity: 1,
                selectedDeliveryMethod: 'PICKUP',
                product: { title: 'Gas' },
              },
            ],
            subOrders: [
              {
                id: 's1',
                items: [
                  {
                    id: 'i1',
                    quantity: 1,
                    selectedDeliveryMethod: 'PICKUP',
                    product: { title: 'Gas' },
                  },
                ],
              },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({
        order: {
          id: 'o-paid',
          orderNumber: 'KM-PAID',
          status: 'DELIVERED',
          paymentStatus: 'COMPLETED',
          items: [
            {
              id: 'i1',
              quantity: 1,
              selectedDeliveryMethod: 'PICKUP',
              pickupPin: '3344',
              product: { title: 'Gas' },
            },
          ],
        },
      });
    const list = await fetchMyOrders();
    expect(list[0]?.items.some((i) => i.pickupPin === '3344')).toBe(true);
    // Gate QR = PICKUP (ya en listado); enrich solo aportó el PIN.
    expect(orderHasPickupQrData(list[0]!)).toBe(true);
    expect(mockGraphqlRequest.mock.calls.map((c) => c[0].operationName)).toEqual([
      'MyOrders',
      'Order',
    ]);
  });

  it('PICKUP sin PIN en listado igual tiene QR (orderHasPickupQrData); enrich no es gate', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      myOrders: [
        {
          id: 'o-cash',
          orderNumber: 'KM-20261212-ABCD',
          status: 'PENDING',
          paymentStatus: 'PENDING',
          paymentMethod: 'CASH',
          items: [
            {
              id: 'i1',
              quantity: 1,
              selectedDeliveryMethod: 'PICKUP',
              pickupPin: null,
              product: { title: 'Producto ejemplo' },
            },
          ],
        },
      ],
    });
    const list = await fetchMyOrders();
    expect(list[0]?.items[0]?.pickupPin).toBeNull();
    expect(orderHasPickupQrData(list[0]!)).toBe(true);
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(1);
    expect(mockGraphqlRequest.mock.calls[0][0].operationName).toBe('MyOrders');
  });
});

describe('enrichBuyerOrderPickupPins', () => {
  beforeEach(() => {
    mockGraphqlRequest.mockReset();
    resetOrderSelectionLevelForTests();
  });

  it('orderEligibleForPickupPinEnrichment: paid/delivered sin PIN', () => {
    expect(
      orderEligibleForPickupPinEnrichment(
        order({ paymentStatus: 'COMPLETED', status: 'DELIVERED', items: [] }),
      ),
    ).toBe(true);
    expect(
      orderEligibleForPickupPinEnrichment(
        order({
          paymentStatus: 'PENDING',
          status: 'EXPIRED',
          items: [],
        }),
      ),
    ).toBe(false);
    expect(
      orderEligibleForPickupPinEnrichment(
        order({
          paymentStatus: 'COMPLETED',
          items: [
            {
              id: 'i1',
              quantity: 1,
              unitPrice: null,
              deliveryMethod: null,
              pickupPin: '11',
              pickupPinExpiresAt: null,
              pickupPinExpirationLabel: null,
              productId: null,
              title: 'x',
              image: null,
              sellerName: null,
            },
          ],
        }),
      ),
    ).toBe(false);
  });

  it('fusiona PINs del detalle en el pedido de lista', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      order: {
        id: 'o1',
        orderNumber: 'KM-1',
        items: [{ id: 'i1', quantity: 1, pickupPin: '9988', product: { title: 'Gas' } }],
      },
    });
    const enriched = await enrichBuyerOrderPickupPins(
      order({
        paymentStatus: 'COMPLETED',
        status: 'DELIVERED',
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
            title: 'Gas',
            image: null,
            sellerName: null,
          },
        ],
      }),
    );
    expect(enriched.items[0]?.pickupPin).toBe('9988');
    expect(orderHasPickupQrData(enriched)).toBe(true);
  });
});

describe('detalle / cancel / refund (P7)', () => {
  beforeEach(() => {
    mockGraphqlRequest.mockReset();
    resetOrderSelectionLevelForTests();
  });

  it('fetchOrder pide order(id) con selection de detalle', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      order: { id: 'o1', orderNumber: 'KM-1', shippingName: 'Ana' },
    });
    const o = await fetchOrder('o1');
    expect(o?.shipping?.name).toBe('Ana');
    const call = mockGraphqlRequest.mock.calls[0][0];
    expect(call).toMatchObject({ operationName: 'Order', withAuth: true, variables: { id: 'o1' } });
    expect(call.query).toContain('shippingName');
  });

  it('fetchOrder degrada selection de detalle ante schema mismatch', async () => {
    const schemaErr = apiErrorFromGraphql({
      message: 'Cannot query field "shippingName" on type "Order".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    // Niveles con ORDER_DETAIL_SCALARS (shippingName); luego cae a ORDER_SCALARS.
    const firstWithoutShipping = ORDER_DETAIL_SELECTION_LEVELS.findIndex(
      (s) => !s.includes('shippingName'),
    );
    expect(firstWithoutShipping).toBeGreaterThan(0);
    for (let i = 0; i < firstWithoutShipping; i += 1) {
      mockGraphqlRequest.mockRejectedValueOnce(schemaErr);
    }
    mockGraphqlRequest.mockResolvedValueOnce({ order: { id: 'o1', orderNumber: 'KM-1' } });
    await fetchOrder('o1');
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(firstWithoutShipping + 1);
    expect(mockGraphqlRequest.mock.calls[0][0].query).toContain('shippingName');
    expect(mockGraphqlRequest.mock.calls[firstWithoutShipping][0].query).not.toContain(
      'shippingName',
    );
    expect(ORDER_DETAIL_SELECTION_LEVELS[firstWithoutShipping]).not.toContain('shippingName');
  });

  it('detalle: al rechazar seller mantiene subOrders en el siguiente nivel', async () => {
    const schemaErr = apiErrorFromGraphql({
      message: 'Cannot query field "seller" on type "Product".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    mockGraphqlRequest.mockRejectedValueOnce(schemaErr).mockResolvedValueOnce({
      order: { id: 'o1', orderNumber: 'KM-1' },
    });
    await fetchOrder('o1');
    const queries = mockGraphqlRequest.mock.calls.map((c) => c[0].query as string);
    expect(queries[1]).toContain('subOrders');
    expect(queries[1]).not.toContain('seller');
  });

  it('cancelOrder envía id y motivo con selection de Order', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      cancelOrder: { id: 'o1', orderNumber: 'KM-1', status: 'CANCELLED' },
    });
    const o = await cancelOrder('o1', '  ya no lo necesito  ');
    expect(o?.status).toBe('CANCELLED');
    const call = mockGraphqlRequest.mock.calls[0][0];
    expect(call).toMatchObject({
      operationName: 'CancelOrder',
      variables: { id: 'o1', reason: 'ya no lo necesito' },
    });
    expect(call.query).toMatch(/mutation CancelOrder\(\$id: ID!, \$reason: String!\)/);
    expect(call.query).toMatch(/cancelOrder\(id: \$id, reason: \$reason\)\s*\{/);
    expect(call.query).toContain('orderNumber');
    expect(call.query).toContain('status');
  });

  it('cancelOrder usa motivo por defecto si reason vacío (String!)', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      cancelOrder: { id: 'o1', orderNumber: 'KM-1', status: 'CANCELLED' },
    });
    await cancelOrder('o1', '   ');
    const call = mockGraphqlRequest.mock.calls[0][0];
    expect(call.variables).toEqual({ id: 'o1', reason: DEFAULT_CANCEL_ORDER_REASON });
    expect(call.query).toContain('$reason: String!');
  });

  it('fetchOrderRefundEligibility y requestOrderRefund', async () => {
    mockGraphqlRequest
      .mockResolvedValueOnce({ orderRefundEligibility: { eligible: true, amount: 9 } })
      .mockResolvedValueOnce({ requestOrderRefund: { id: 'rr1', status: 'PENDING_SELLER' } });
    const elig = await fetchOrderRefundEligibility('o1');
    expect(elig).toEqual({ eligible: true, reason: null, eligibleUntil: null, amount: 9 });
    await requestOrderRefund('o1', 'defectuoso');
    expect(mockGraphqlRequest.mock.calls[1][0]).toMatchObject({
      operationName: 'RequestOrderRefund',
      variables: { orderId: 'o1', reason: 'defectuoso' },
    });
  });
});
