import { apiErrorFromGraphql, createApiError } from './errors';

const mockGraphqlRequest = jest.fn();
jest.mock('./graphqlClient', () => ({
  graphqlRequest: (...args: unknown[]) => mockGraphqlRequest(...args),
}));

import {
  canResumeTransfermovilPayment,
  fetchMyOrders,
  isOrderPaid,
  isTransfermovilMethod,
  mergeOrderPages,
  normalizeOrder,
  ORDER_SELECTION_LEVELS,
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
    createdAt: '2026-12-04T11:00:00Z',
    expiresAt: '2026-12-04T12:30:00Z',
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
});

describe('fetchMyOrders', () => {
  beforeEach(() => {
    mockGraphqlRequest.mockReset();
    resetOrderSelectionLevelForTests();
  });

  it('pide myOrders con Bearer y paginación', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ myOrders: [{ id: 'o1', orderNumber: 'KM-1' }, { id: 'bad' }] });
    const list = await fetchMyOrders({ limit: 20, offset: 40 });
    expect(list.map((o) => o.orderNumber)).toEqual(['KM-1']);
    const call = mockGraphqlRequest.mock.calls[0][0];
    expect(call).toMatchObject({ operationName: 'MyOrders', withAuth: true, variables: { limit: 20, offset: 40 } });
    expect(call.query).toContain('subOrders');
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
