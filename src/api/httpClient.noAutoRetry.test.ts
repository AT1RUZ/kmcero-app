/**
 * `noAutoRetry` (POST pay): ningún caso de httpClient reenvía la petición.
 */

import { ApiError } from './errors';

const mockRawFetch = jest.fn();
const mockEnsureFreshDevicePass = jest.fn(async (_force?: boolean) => 'dp');
const mockInvalidateMeta = jest.fn();
const mockClearAuthSession = jest.fn(async () => undefined);
const mockTryRefreshJwt = jest.fn(async (): Promise<string | null> => null);

jest.mock('./transport', () => ({
  ...jest.requireActual('./transport'),
  rawFetch: (...args: unknown[]) => mockRawFetch(...args),
  sleep: async () => undefined,
}));
jest.mock('./attest', () => ({
  ensureFreshDevicePass: (force?: boolean) => mockEnsureFreshDevicePass(force),
  noteDevicePassPopMode: jest.fn(),
}));
jest.mock('./metaStore', () => ({
  getClientPath: async () => '/api/client/slot-pay',
  invalidateMeta: () => mockInvalidateMeta(),
}));
jest.mock('../security/pop', () => ({ getPopSigner: jest.fn(), signPopHeaders: jest.fn() }));
jest.mock('../security/secureStorage', () => ({
  decodeDevicePassType: () => null,
  secureStorage: {
    getInstallationMeta: async () => null,
    getJwt: async () => 'jwt',
    getHumanPass: async () => 'hp',
    clearAuthSession: () => mockClearAuthSession(),
  },
}));
jest.mock('./auth', () => ({
  ensureFreshJwt: async () => 'jwt',
  tryRefreshJwt: () => mockTryRefreshJwt(),
  resolveUnauthorizedBan: async () => null,
}));

import { apiRequest, setUnauthorizedHandler } from './httpClient';

function fakeResponse(status: number, body = ''): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    text: async () => body,
  } as unknown as Response;
}

const payOpts = {
  method: 'POST' as const,
  pathKind: 'pay' as const,
  body: '{"p":"x"}',
  withAuth: true,
  withHumanPass: true,
  noAutoRetry: true,
};

describe('apiRequest noAutoRetry (POST pay)', () => {
  const onUnauthorized = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    setUnauthorizedHandler(onUnauthorized);
  });

  it('403 vacío: re-atesta x-dp pero no reenvía', async () => {
    mockRawFetch.mockResolvedValueOnce(fakeResponse(403));
    const res = await apiRequest(payOpts);
    expect(res.status).toBe(403);
    expect(mockRawFetch).toHaveBeenCalledTimes(1);
    expect(mockEnsureFreshDevicePass).toHaveBeenCalledWith(true);
  });

  it('400 vacío: re-atesta x-dp pero no reenvía', async () => {
    mockRawFetch.mockResolvedValueOnce(fakeResponse(400));
    const res = await apiRequest(payOpts);
    expect(res.status).toBe(400);
    expect(mockRawFetch).toHaveBeenCalledTimes(1);
    expect(mockEnsureFreshDevicePass).toHaveBeenCalledWith(true);
  });

  it('404 vacío en slot rotado: invalida meta pero no reenvía', async () => {
    mockRawFetch.mockResolvedValueOnce(fakeResponse(404));
    const res = await apiRequest(payOpts);
    expect(res.status).toBe(404);
    expect(mockRawFetch).toHaveBeenCalledTimes(1);
    expect(mockInvalidateMeta).toHaveBeenCalled();
  });

  it('401 con refresh OK: renueva JWT, no reenvía y no cierra sesión', async () => {
    mockTryRefreshJwt.mockResolvedValueOnce('jwt-nuevo');
    mockRawFetch.mockResolvedValueOnce(fakeResponse(401));
    await expect(apiRequest(payOpts)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(mockRawFetch).toHaveBeenCalledTimes(1);
    expect(mockClearAuthSession).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('401 sin refresh: flujo unauthorized normal, sin reenvío', async () => {
    mockRawFetch.mockResolvedValueOnce(fakeResponse(401));
    await expect(apiRequest(payOpts)).rejects.toBeInstanceOf(ApiError);
    expect(mockRawFetch).toHaveBeenCalledTimes(1);
    expect(mockClearAuthSession).toHaveBeenCalled();
    expect(onUnauthorized).toHaveBeenCalledWith({ ban: null });
  });

  it('error de red: no reintenta', async () => {
    mockRawFetch.mockRejectedValueOnce(new ApiError({ code: 'NETWORK_ERROR', action: 'checkConnectivity', message: 'x' }));
    await expect(apiRequest(payOpts)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });
    expect(mockRawFetch).toHaveBeenCalledTimes(1);
  });

  it('control: sin noAutoRetry un 403 vacío sí se reintenta una vez', async () => {
    mockRawFetch.mockResolvedValueOnce(fakeResponse(403)).mockResolvedValueOnce(fakeResponse(200, '{"ok":true}'));
    const res = await apiRequest({ ...payOpts, noAutoRetry: false });
    expect(res.status).toBe(200);
    expect(mockRawFetch).toHaveBeenCalledTimes(2);
  });

  it('onDispatch se invoca justo antes de enviar', async () => {
    const onDispatch = jest.fn();
    mockRawFetch.mockResolvedValueOnce(fakeResponse(200, '{"p":"y"}'));
    await apiRequest({ ...payOpts, onDispatch });
    expect(onDispatch).toHaveBeenCalledTimes(1);
  });
});
