/**
 * HTTP 401 sin JWT (catálogo anónimo / PUBLIC_SHOP_ENABLED=off): no cerrar sesión.
 */

import { ApiError } from './errors';

const mockRawFetch = jest.fn();
const mockEnsureFreshDevicePass = jest.fn(async () => 'dp');
const mockClearAuthSession = jest.fn(async () => undefined);
let mockJwt: string | null = null;

jest.mock('./transport', () => ({
  ...jest.requireActual('./transport'),
  rawFetch: (...args: unknown[]) => mockRawFetch(...args),
  sleep: async () => undefined,
}));
jest.mock('./attest', () => ({
  ensureFreshDevicePass: () => mockEnsureFreshDevicePass(),
  noteDevicePassPopMode: jest.fn(),
}));
jest.mock('./metaStore', () => ({
  getClientPath: async () => '/api/graphql',
  invalidateMeta: jest.fn(),
}));
jest.mock('../security/pop', () => ({ getPopSigner: jest.fn(), signPopHeaders: jest.fn() }));
jest.mock('../security/secureStorage', () => ({
  decodeDevicePassType: () => null,
  secureStorage: {
    getInstallationMeta: async () => null,
    getJwt: async () => mockJwt,
    getHumanPass: async () => null,
    clearAuthSession: () => mockClearAuthSession(),
  },
}));
jest.mock('./auth', () => ({
  ensureFreshJwt: async () => null,
  tryRefreshJwt: async () => null,
  resolveUnauthorizedBan: async () => null,
}));

import { apiRequest, setUnauthorizedHandler } from './httpClient';

function fakeResponse(status: number, body: string): Response {
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null },
    text: async () => body,
  } as unknown as Response;
}

describe('apiRequest 401 anónimo vs con JWT', () => {
  const onUnauthorized = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockJwt = null;
    setUnauthorizedHandler(onUnauthorized);
  });

  it('sin JWT: lanza UNAUTHENTICATED pero no limpia sesión ni llama al handler', async () => {
    mockRawFetch.mockResolvedValueOnce(
      fakeResponse(401, JSON.stringify({ message: 'Inicia sesión para ver el catálogo.' })),
    );
    await expect(
      apiRequest({ method: 'POST', pathKind: 'graphql', body: '{}', withAuth: true }),
    ).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
      message: 'Inicia sesión para ver el catálogo.',
    });
    expect(mockClearAuthSession).not.toHaveBeenCalled();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('con JWT: limpia sesión y avisa al handler', async () => {
    mockJwt = 'jwt';
    mockRawFetch.mockResolvedValueOnce(fakeResponse(401, JSON.stringify({ error: 'No autenticado' })));
    await expect(
      apiRequest({ method: 'POST', pathKind: 'graphql', body: '{}', withAuth: true }),
    ).rejects.toBeInstanceOf(ApiError);
    expect(mockClearAuthSession).toHaveBeenCalled();
    expect(onUnauthorized).toHaveBeenCalledWith({ ban: null });
  });
});
