import { apiErrorFromGraphql, createApiError } from './errors';

const mockGraphqlRequest = jest.fn();
jest.mock('./graphqlClient', () => ({
  graphqlRequest: (...args: unknown[]) => mockGraphqlRequest(...args),
}));

import {
  canCancelOrder,
  canResumeTransfermovilPayment,
  cancelOrder,
  fetchMyOrders,
  fetchOrder,
  fetchOrderRefundEligibility,
  isOrderPaid,
  isTransfermovilMethod,
  mergeOrderPages,
  normalizeOrder,
  normalizeRefundEligibility,
  ORDER_DETAIL_SELECTION_LEVELS,
  ORDER_SELECTION_LEVELS,
  requestOrderRefund,
  resetOrderSelectionLevelForTests,
  type BuyerOrder,
} from './orders';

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
    cancelledAt: null,
    cancellationReason: null,
    shipping: null,
    tmAwaitingStockReservation: false,
    items: [],
    subOrderCount: 0,
    ...partial,
  };
}

describe('normalizeOrder', () => {
  it('descarta nodos sin id u orderNumber', () => {
    expect(normalizeOrder(null)).toBeNull();
    expect(normalizeOrder({ id: 'x' })).toBeNull();
  });

  it('toma ítems de sub-pedidos si el raíz no trae', () => {
    const o = normalizeOrder({
      id: 'r1',
      orderNumber: 'KM-R',
      total: 30,
      items: [],
      subOrders: [
        { id: 's1', items: [{ id: 'i1', quantity: 2, priceAtPurchase: 5, product: { id: 'p1', title: 'Aceite', images: ['/a.jpg'] } }] },
        { id: 's2', items: [{ id: 'i2', quantity: 1, product: { title: 'Arroz' } }] },
      ],
    });
    expect(o?.subOrderCount).toBe(2);
    expect(o?.items.map((i) => i.title)).toEqual(['Aceite', 'Arroz']);
    expect(o?.items[0]).toMatchObject({ quantity: 2, unitPrice: 5, image: '/a.jpg' });
    expect(o?.status).toBeNull();
  });

  it('normaliza shipping y fechas de detalle', () => {
    const o = normalizeOrder({
      id: 'd1',
      orderNumber: 'KM-D',
      shippingName: 'Ana',
      shippingAddress: 'Calle 1',
      shippingCity: 'Habana',
      shippingPhone: '51234567',
      paidAt: '2026-12-04T11:30:00Z',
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
    expect(o?.shipping).toMatchObject({ name: 'Ana', address: 'Calle 1', city: 'Habana', phone: '51234567' });
    expect(o?.paidAt).toBe('2026-12-04T11:30:00Z');
    expect(o?.tmAwaitingStockReservation).toBe(true);
    expect(o?.items[0]).toMatchObject({ pickupPin: '9988', pickupPinExpiresAt: '2026-12-05T12:00:00Z' });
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

  it('pide myOrders con Bearer, paginación y banner TM de listado', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ myOrders: [{ id: 'o1', orderNumber: 'KM-1' }, { id: 'bad' }] });
    const list = await fetchMyOrders({ limit: 20, offset: 40 });
    expect(list.map((o) => o.orderNumber)).toEqual(['KM-1']);
    const call = mockGraphqlRequest.mock.calls[0][0];
    expect(call).toMatchObject({ operationName: 'MyOrders', withAuth: true, variables: { limit: 20, offset: 40 } });
    expect(call.query).toContain('subOrders');
    expect(call.query).toContain('tmAwaitingStockReservation');
  });

  it('degrada el selection set si el schema rechaza un campo y lo recuerda', async () => {
    const schemaErr = apiErrorFromGraphql({
      message: 'Cannot query field "subOrders" on type "Order".',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    mockGraphqlRequest
      .mockRejectedValueOnce(schemaErr)
      .mockResolvedValueOnce({ myOrders: [] })
      .mockResolvedValueOnce({ myOrders: [] });
    await fetchMyOrders();
    await fetchMyOrders();
    const queries = mockGraphqlRequest.mock.calls.map((c) => c[0].query as string);
    expect(queries[0]).toContain(ORDER_SELECTION_LEVELS[0].trim().split('\n')[0].trim());
    expect(queries[1]).not.toContain('subOrders');
    expect(queries[2]).not.toContain('subOrders');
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
    mockGraphqlRequest
      .mockRejectedValueOnce(schemaErr)
      .mockRejectedValueOnce(schemaErr)
      .mockResolvedValueOnce({ order: { id: 'o1', orderNumber: 'KM-1' } });
    await fetchOrder('o1');
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(3);
    expect(mockGraphqlRequest.mock.calls[0][0].query).toContain('shippingName');
    expect(mockGraphqlRequest.mock.calls[2][0].query).not.toContain('shippingName');
    expect(ORDER_DETAIL_SELECTION_LEVELS[2]).not.toContain('shippingName');
  });

  it('cancelOrder envía id y motivo', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      cancelOrder: { id: 'o1', orderNumber: 'KM-1', status: 'CANCELLED' },
    });
    const o = await cancelOrder('o1', '  ya no lo necesito  ');
    expect(o?.status).toBe('CANCELLED');
    expect(mockGraphqlRequest.mock.calls[0][0]).toMatchObject({
      operationName: 'CancelOrder',
      variables: { id: 'o1', reason: 'ya no lo necesito' },
    });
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
