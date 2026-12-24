import { parseDeepLink } from './deepLinks';

type Parsed = {
  hostname: string | null;
  path: string | null;
  queryParams: Record<string, string | undefined>;
};

jest.mock('expo-linking', () => ({
  parse: (url: string): Parsed => {
    if (url.startsWith('kmcero://')) {
      const rest = url.slice('kmcero://'.length);
      const [pathPart, query = ''] = rest.split('?');
      const queryParams: Record<string, string | undefined> = {};
      for (const pair of query.split('&').filter(Boolean)) {
        const [k, v] = pair.split('=');
        queryParams[decodeURIComponent(k)] = v ? decodeURIComponent(v) : undefined;
      }
      const segments = pathPart.split('/').filter(Boolean);
      return {
        hostname: segments[0] ?? null,
        path: pathPart,
        queryParams,
      };
    }
    const u = new URL(url);
    const queryParams: Record<string, string | undefined> = {};
    u.searchParams.forEach((v, k) => {
      queryParams[k] = v;
    });
    return {
      hostname: u.hostname,
      path: u.pathname.replace(/^\//, ''),
      queryParams,
    };
  },
}));

describe('parseDeepLink', () => {
  it('abre verificar-email con token', () => {
    expect(parseDeepLink('kmcero://verificar-email?token=abc')).toEqual({
      screen: 'verificarEmail',
      params: { token: 'abc' },
    });
  });

  it('abre product/:id desde scheme', () => {
    expect(parseDeepLink('kmcero://product/prod_123')).toEqual({
      screen: 'shop',
      params: { productId: 'prod_123' },
    });
  });

  it('abre product/:id desde https', () => {
    expect(parseDeepLink('https://www.kmcero.cu/product/cmxyz')).toEqual({
      screen: 'shop',
      params: { productId: 'cmxyz' },
    });
  });

  it('abre /productos/:id (plural)', () => {
    expect(parseDeepLink('https://www.kmcero.cu/productos/prod_123')).toEqual({
      screen: 'shop',
      params: { productId: 'prod_123' },
    });
  });

  it('abre reset-password', () => {
    expect(parseDeepLink('kmcero://reset-password?token=t1')).toEqual({
      screen: 'recuperarNueva',
      params: { token: 't1' },
    });
  });

  it('abre recuperar/nueva con #token= (formato del correo)', () => {
    expect(
      parseDeepLink('https://www.kmcero.cu/recuperar/nueva#token=abc123hex'),
    ).toEqual({
      screen: 'recuperarNueva',
      params: { token: 'abc123hex' },
    });
  });

  it('devuelve null si no reconoce la URL', () => {
    expect(parseDeepLink('kmcero://unknown/path')).toBeNull();
  });
});
