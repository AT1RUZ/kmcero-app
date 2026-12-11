import {
  apiErrorFromGraphql,
  apiErrorFromHttp,
  createApiError,
  looksLikeStockError,
} from './errors';
import { setLocaleForTests, t, userErrorMessage } from '../i18n';

describe('errors stock / captcha / rate (C16)', () => {
  beforeEach(() => setLocaleForTests('es'));
  afterEach(() => setLocaleForTests(null));

  it('detecta mensajes de stock', () => {
    expect(looksLikeStockError('Sin stock')).toBe(true);
    expect(looksLikeStockError('Stock insuficiente')).toBe(true);
    expect(looksLikeStockError('Out of stock')).toBe(true);
    expect(looksLikeStockError('Teléfono inválido')).toBe(false);
    expect(looksLikeStockError(undefined, 'OUT_OF_STOCK')).toBe(true);
  });

  it('mapea GraphQL/REST a OUT_OF_STOCK', () => {
    expect(
      apiErrorFromGraphql({
        message: 'Stock insuficiente',
        extensions: { code: 'BAD_USER_INPUT' },
      }).code,
    ).toBe('OUT_OF_STOCK');
    expect(
      apiErrorFromGraphql({
        message: 'Agotado',
        extensions: { code: 'OUT_OF_STOCK' },
      }).code,
    ).toBe('OUT_OF_STOCK');
    expect(
      apiErrorFromHttp({ status: 400, body: { error: 'Sin stock', code: 'OUT_OF_STOCK' } }).code,
    ).toBe('OUT_OF_STOCK');
  });

  it('userErrorMessage: captcha, rate wait, stock', () => {
    expect(userErrorMessage(createApiError('CAPTCHA_REGENERATE', 'x'))).toBe(t('error_captcha'));
    expect(userErrorMessage(createApiError('RATE_LIMITED', 'x', { retryAfterSec: 5 }))).toBe(
      t('error_rate_limited_wait', { seconds: 5 }),
    );
    expect(userErrorMessage(createApiError('OUT_OF_STOCK', 'x'))).toBe(t('error_stock'));
    expect(
      userErrorMessage(
        apiErrorFromGraphql({
          message: 'Stock insuficiente',
          extensions: { code: 'BAD_USER_INPUT' },
        }),
      ),
    ).toBe('Stock insuficiente');
  });
});
