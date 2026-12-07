/**
 * GraphQL responde UNAUTHENTICATED con HTTP 200: debe cerrar sesión igual que un 401.
 */

const mockApiRequest = jest.fn();
const mockHandleSessionUnauthorized = jest.fn(async () => undefined);
const mockTryRefreshSessionJwt = jest.fn(async () => false);
const mockGetJwt = jest.fn(async (): Promise<string | null> => 'jwt');

jest.mock('./httpClient', () => ({
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
  handleSessionUnauthorized: () => mockHandleSessionUnauthorized(),
  tryRefreshSessionJwt: () => mockTryRefreshSessionJwt(),
}));
jest.mock('../security/secureStorage', () => ({
  secureStorage: { getJwt: () => mockGetJwt() },
}));

import { graphqlRequest } from './graphqlClient';

function gqlResponse(body: unknown) {
  return { status: 200, ok: true, headers: { get: () => null }, body };
}

const unauthenticated = gqlResponse({
  data: null,
  errors: [{ message: 'No autenticado', extensions: { code: 'UNAUTHENTICATED' } }],
});

describe('graphqlRequest + UNAUTHENTICATED (HTTP 200)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetJwt.mockResolvedValue('jwt');
    mockTryRefreshSessionJwt.mockResolvedValue(false);
  });

  it('sin refresh posible: limpia sesión vía handler y lanza UNAUTHENTICATED', async () => {
    mockApiRequest.mockResolvedValueOnce(unauthenticated);
    await expect(graphqlRequest({ query: 'query Me { me { id } }' })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(mockTryRefreshSessionJwt).toHaveBeenCalledTimes(1);
    expect(mockHandleSessionUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('con refresh OK: reintenta una vez y devuelve data', async () => {
    mockTryRefreshSessionJwt.mockResolvedValueOnce(true);
    mockApiRequest.mockResolvedValueOnce(unauthenticated).mockResolvedValueOnce(gqlResponse({ data: { me: { id: '1' } } }));
    await expect(graphqlRequest<{ me: { id: string } }>({ query: 'q' })).resolves.toEqual({ me: { id: '1' } });
    expect(mockApiRequest).toHaveBeenCalledTimes(2);
    expect(mockHandleSessionUnauthorized).not.toHaveBeenCalled();
  });

  it('noAutoRetry: tras refresh OK no reenvía la operación', async () => {
    mockTryRefreshSessionJwt.mockResolvedValueOnce(true);
    mockApiRequest.mockResolvedValueOnce(unauthenticated);
    await expect(graphqlRequest({ query: 'q', noAutoRetry: true })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
      action: 'none',
    });
    expect(mockApiRequest).toHaveBeenCalledTimes(1);
    expect(mockHandleSessionUnauthorized).not.toHaveBeenCalled();
  });

  it('respeta suppressUnauthorizedHandler', async () => {
    mockApiRequest.mockResolvedValueOnce(unauthenticated);
    await expect(graphqlRequest({ query: 'q', suppressUnauthorizedHandler: true })).rejects.toMatchObject({
      code: 'UNAUTHENTICATED',
    });
    expect(mockHandleSessionUnauthorized).not.toHaveBeenCalled();
    expect(mockTryRefreshSessionJwt).not.toHaveBeenCalled();
  });

  it('anónimo (sin JWT) o withAuth=false: no toca la sesión', async () => {
    mockGetJwt.mockResolvedValue(null);
    mockApiRequest.mockResolvedValueOnce(unauthenticated);
    await expect(graphqlRequest({ query: 'q' })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    mockGetJwt.mockResolvedValue('jwt');
    mockApiRequest.mockResolvedValueOnce(unauthenticated);
    await expect(graphqlRequest({ query: 'q', withAuth: false })).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(mockHandleSessionUnauthorized).not.toHaveBeenCalled();
  });

  it('otros errores GraphQL no cierran sesión', async () => {
    mockApiRequest.mockResolvedValueOnce(
      gqlResponse({ errors: [{ message: 'x', extensions: { code: 'BAD_USER_INPUT' } }] }),
    );
    await expect(graphqlRequest({ query: 'q' })).rejects.toMatchObject({ code: 'BAD_USER_INPUT' });
    expect(mockHandleSessionUnauthorized).not.toHaveBeenCalled();
  });
});
