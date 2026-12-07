import { createApiError } from './errors';
import { isAnonymousCatalogAuthError } from './shop';

describe('isAnonymousCatalogAuthError', () => {
  it('detecta catálogo anónimo con mensaje de login', () => {
    const err = createApiError('UNAUTHENTICATED', 'Inicia sesión para ver el catálogo.');
    expect(isAnonymousCatalogAuthError(err, false)).toBe(true);
  });

  it('con JWT no es catálogo anónimo', () => {
    const err = createApiError('UNAUTHENTICATED', 'Inicia sesión para ver el catálogo.');
    expect(isAnonymousCatalogAuthError(err, true)).toBe(false);
  });

  it('otros UNAUTHENTICATED sin mensaje de catálogo → false', () => {
    const err = createApiError('UNAUTHENTICATED', 'No autenticado');
    expect(isAnonymousCatalogAuthError(err, false)).toBe(false);
  });
});
