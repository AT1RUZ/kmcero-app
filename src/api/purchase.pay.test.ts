/**
 * POST pay Transfermóvil: un solo envío (`noAutoRetry`) y, si queda sin respuesta,
 * ningún POST nuevo sin confirmación explícita.
 */

import { ApiError, createApiError } from './errors';

const mockApiRequest = jest.fn();
const mockApiRequestJson = jest.fn();

jest.mock('./httpClient', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  apiRequestJson: (...args: unknown[]) => mockApiRequestJson(...args),
}));
jest.mock('./graphqlClient', () => ({ opaqueMutation: jest.fn() }));
jest.mock('./shop', () => ({ fetchCartReservationJob: jest.fn() }));
jest.mock('./attest', () => ({ ensureFreshDevicePass: jest.fn(), isDevicePassExpiring: () => false }));
jest.mock('./metaStore', () => ({ invalidateMeta: jest.fn() }));
jest.mock('../security/crypto/w0', () => ({
  wrapOpaqueW0: (plain: string) => plain,
  unwrapOpaqueW0: (enc: string) => enc,
}));
let mockSolution = 0;
jest.mock('../security/crypto/altcha', () => ({
  asAltchaChallenge: (x: unknown) => x,
  solveAltcha: async () => ({ payloadB64: `sol-${++mockSolution}` }),
}));
const mockSetUncertainPay = jest.fn(async (_v: unknown) => undefined);
const mockGetUncertainPay = jest.fn(async (): Promise<unknown> => null);
const mockSetTmOrderNumbers = jest.fn(async (_v: unknown) => undefined);
const mockGetTmOrderNumbers = jest.fn(async (): Promise<string[]> => []);
const mockSetTmPendingResume = jest.fn(async (_v: unknown) => undefined);
const mockGetTmPendingResume = jest.fn(async (): Promise<string | null> => null);
const mockSetTmActivePay = jest.fn(async (_v: unknown) => undefined);
const mockGetTmActivePay = jest.fn(async (): Promise<unknown> => null);
jest.mock('../security/secureStorage', () => ({
  secureStorage: {
    getHumanPass: async () => 'hp',
    getDevicePass: async () => 'dp',
    setUncertainPay: (v: unknown) => mockSetUncertainPay(v),
    getUncertainPay: () => mockGetUncertainPay(),
    setTmOrderNumbers: (v: unknown) => mockSetTmOrderNumbers(v),
    getTmOrderNumbers: () => mockGetTmOrderNumbers(),
    setTmPendingResume: (v: unknown) => mockSetTmPendingResume(v),
    getTmPendingResume: () => mockGetTmPendingResume(),
    setTmActivePay: (v: unknown) => mockSetTmActivePay(v),
    getTmActivePay: () => mockGetTmActivePay(),
  },
  isJwtExpiring: () => false,
}));

import {
  clearUncertainTransfermovilPay,
  getUncertainTransfermovilPay,
  hydrateUncertainTransfermovilPay,
  payTransfermovil,
  resumeTransfermovilPaySession,
  UNCERTAIN_PAY_TTL_MS,
} from './purchase';

type ReqOpts = { pathKind?: string; noAutoRetry?: boolean; maxRetries?: number; onDispatch?: () => void };

const syncOk = { status: 200, ok: true, headers: { get: () => null }, body: { p: JSON.stringify({ c: 1 }) } };

const input = {
  phone: '55555555',
  shippingAddressId: 'addr-1',
  itemDeliveryMethods: [{ productId: 'p1', deliveryMethod: 'PICKUP' }],
};

function payCalls(): ReqOpts[] {
  return mockApiRequest.mock.calls.map((c) => c[0] as ReqOpts).filter((o) => o.pathKind === 'pay');
}

describe('payTransfermovil', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearUncertainTransfermovilPay();
  });

  it('el POST pay sale con noAutoRetry y maxRetries 0', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      return {
        status: 200,
        ok: true,
        headers: { get: () => null },
        body: { p: JSON.stringify({ success: true, orderNumber: 'KM-1' }) },
      };
    });
    await expect(payTransfermovil(input)).resolves.toMatchObject({ orderNumber: 'KM-1' });
    expect(payCalls()).toHaveLength(1);
    expect(payCalls()[0]).toMatchObject({ noAutoRetry: true, maxRetries: 0 });
  });

  it('timeout tras enviar: PAY_OUTCOME_UNKNOWN y bloquea un POST nuevo no confirmado', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      throw createApiError('NETWORK_ERROR', 'Tiempo de espera agotado');
    });

    await expect(payTransfermovil(input)).rejects.toMatchObject({ code: 'PAY_OUTCOME_UNKNOWN' });
    expect(payCalls()).toHaveLength(1);
    expect(getUncertainTransfermovilPay()).not.toBeNull();

    await expect(payTransfermovil(input)).rejects.toMatchObject({ code: 'PAY_OUTCOME_UNKNOWN' });
    expect(payCalls()).toHaveLength(1);

    await expect(payTransfermovil(input, { confirmAfterUncertain: true })).rejects.toBeInstanceOf(ApiError);
    expect(payCalls()).toHaveLength(2);
  });

  it('conserva el orderNumber conocido para retomar con pay-session', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      throw createApiError('NETWORK_ERROR', 'red');
    });
    await expect(payTransfermovil({ ...input, resumeOrderNumber: 'KM-9' })).rejects.toMatchObject({
      code: 'PAY_OUTCOME_UNKNOWN',
      orderNumber: 'KM-9',
    });

    mockApiRequestJson.mockResolvedValueOnce({ orderId: 'o9', orderNumber: 'KM-9', amount: 10, qrCode: '{}' });
    const resumed = await resumeTransfermovilPaySession('KM-9');
    expect(resumed.pay).toMatchObject({ orderNumber: 'KM-9', resumed: true });
    expect(payCalls()).toHaveLength(1);
    expect(getUncertainTransfermovilPay()).toBeNull();
  });

  it('fallo antes de enviar (sin dispatch) no marca el pago como incierto', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      throw createApiError('NETWORK_ERROR', 'attest sin red');
    });
    await expect(payTransfermovil(input)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(getUncertainTransfermovilPay()).toBeNull();
  });

  it('respuesta HTTP definitiva (p. ej. 400) no marca incierto', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      return { status: 400, ok: false, headers: { get: () => null }, body: { error: 'Datos inválidos' } };
    });
    await expect(payTransfermovil(input)).rejects.toMatchObject({ httpStatus: 400 });
    expect(getUncertainTransfermovilPay()).toBeNull();
  });

  it('persiste el pago incierto en SecureStore y lo borra al resolverse', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      throw createApiError('NETWORK_ERROR', 'red');
    });
    await expect(payTransfermovil({ ...input, resumeOrderNumber: 'KM-5' })).rejects.toMatchObject({
      code: 'PAY_OUTCOME_UNKNOWN',
    });
    expect(mockSetUncertainPay).toHaveBeenLastCalledWith(
      expect.objectContaining({ resumeOrderNumber: 'KM-5', at: expect.any(Number) }),
    );
    clearUncertainTransfermovilPay();
    expect(mockSetUncertainPay).toHaveBeenLastCalledWith(null);
  });

  it('502/504 tras onDispatch → PAY_OUTCOME_UNKNOWN (el pedido pudo crearse)', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      return { status: 502, ok: false, headers: { get: () => null }, body: { error: 'Bad Gateway' } };
    });
    await expect(payTransfermovil(input)).rejects.toMatchObject({ code: 'PAY_OUTCOME_UNKNOWN' });
    expect(getUncertainTransfermovilPay()).not.toBeNull();
    expect(payCalls()).toHaveLength(1);

    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      return { status: 504, ok: false, headers: { get: () => null }, body: { error: 'Gateway Timeout' } };
    });
    clearUncertainTransfermovilPay();
    await expect(payTransfermovil(input)).rejects.toMatchObject({ code: 'PAY_OUTCOME_UNKNOWN' });
    expect(getUncertainTransfermovilPay()).not.toBeNull();
  });

  it('CLIENT_OUT_OF_SYNC no reintenta solo el POST pay', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      return {
        status: 403,
        ok: false,
        headers: { get: () => null },
        body: { error: 'sync', code: 'CLIENT_OUT_OF_SYNC' },
      };
    });
    await expect(payTransfermovil(input)).rejects.toMatchObject({ code: 'CLIENT_OUT_OF_SYNC' });
    expect(payCalls()).toHaveLength(1);
    expect(getUncertainTransfermovilPay()).toBeNull();
  });
});

describe('hydrateUncertainTransfermovilPay', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearUncertainTransfermovilPay();
  });

  it('tras reiniciar la app sigue bloqueando un POST pay nuevo', async () => {
    mockGetUncertainPay.mockResolvedValueOnce({ at: Date.now() - 60_000, resumeOrderNumber: 'KM-7' });
    await hydrateUncertainTransfermovilPay();
    expect(getUncertainTransfermovilPay()).toMatchObject({ resumeOrderNumber: 'KM-7' });
    await expect(payTransfermovil(input)).rejects.toMatchObject({
      code: 'PAY_OUTCOME_UNKNOWN',
      orderNumber: 'KM-7',
    });
    expect(payCalls()).toHaveLength(0);
  });

  it('descarta un registro caducado o malformado', async () => {
    mockGetUncertainPay.mockResolvedValueOnce({ at: Date.now() - UNCERTAIN_PAY_TTL_MS - 1 });
    await hydrateUncertainTransfermovilPay();
    expect(getUncertainTransfermovilPay()).toBeNull();

    mockGetUncertainPay.mockResolvedValueOnce({ at: 'ayer' });
    await hydrateUncertainTransfermovilPay();
    expect(getUncertainTransfermovilPay()).toBeNull();
  });
});

describe('resumeTransfermovilPaySession (Mis pedidos → Retomar pago)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearUncertainTransfermovilPay();
  });

  it('usa solo GET pay-session, nunca POST pay', async () => {
    mockApiRequestJson.mockResolvedValueOnce({
      orderId: 'o1',
      orderNumber: 'KM-1',
      externalId: 'KM-1',
      amount: 25,
      qrCode: '{"id_transaccion":"KM-1"}',
      paymentPayload: 'TM-PAYLOAD',
      paid: false,
      expired: false,
    });
    const r = await resumeTransfermovilPaySession('KM-1');
    expect(mockApiRequestJson).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', path: '/api/transfermovil/pay-session', query: { orderNumber: 'KM-1' } }),
    );
    expect(mockApiRequest).not.toHaveBeenCalled();
    expect(r).toMatchObject({ paid: false, expired: false, pay: { orderNumber: 'KM-1', paymentPayload: 'TM-PAYLOAD' } });
  });

  it('propaga paid / expired del servidor', async () => {
    mockApiRequestJson.mockResolvedValueOnce({ orderId: 'o2', orderNumber: 'KM-2', amount: 1, paid: true });
    await expect(resumeTransfermovilPaySession('KM-2')).resolves.toMatchObject({ paid: true, expired: false });
    mockApiRequestJson.mockResolvedValueOnce({ orderId: 'o3', orderNumber: 'KM-3', amount: 1, expired: true });
    await expect(resumeTransfermovilPaySession('KM-3')).resolves.toMatchObject({ paid: false, expired: true });
  });

  it('si pay-session falla, el pago incierto sigue bloqueado', async () => {
    mockApiRequest.mockImplementation(async (opts: ReqOpts) => {
      if (opts.pathKind === 'sync') return syncOk;
      opts.onDispatch?.();
      throw createApiError('NETWORK_ERROR', 'red');
    });
    await expect(payTransfermovil({ ...input, resumeOrderNumber: 'KM-4' })).rejects.toMatchObject({
      code: 'PAY_OUTCOME_UNKNOWN',
    });
    mockApiRequestJson.mockRejectedValueOnce(createApiError('NETWORK_ERROR', 'red'));
    await expect(resumeTransfermovilPaySession('KM-4')).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(getUncertainTransfermovilPay()).not.toBeNull();
  });
});
