import { apiErrorFromGraphql, apiErrorFromHttp, createApiError } from '../api/errors';
import { setLocaleForTests, t } from '../i18n';
import { authErrorMessage, shouldReloadCaptcha } from './authNavigation';

describe('authErrorMessage', () => {
  beforeEach(() => setLocaleForTests('es'));
  afterEach(() => setLocaleForTests(null));

  it('login UNAUTHENTICATED muestra mensaje del servidor, sin 401 ni código GraphQL', () => {
    const err = apiErrorFromGraphql({
      message: 'Credenciales inválidas.',
      extensions: { code: 'UNAUTHENTICATED' },
    });
    const msg = authErrorMessage(err);
    expect(msg).toBe('Credenciales inválidas.');
    expect(msg).not.toMatch(/401|UNAUTHENTICATED|GraphQL|HTTP/i);
  });

  it('UNAUTHENTICATED sin mensaje usable → login_invalid_credentials', () => {
    const err = apiErrorFromHttp({ status: 401, body: '' });
    expect(authErrorMessage(err)).toBe(t('login_invalid_credentials'));
    expect(authErrorMessage(err)).not.toMatch(/401|UNAUTHENTICATED/i);
  });

  it('no rompe CAPTCHA_WRONG / CAPTCHA_REGENERATE', () => {
    expect(authErrorMessage(createApiError('CAPTCHA_WRONG', 'x'))).toBe(t('captcha_wrong'));
    expect(authErrorMessage(createApiError('CAPTCHA_REGENERATE', 'x'))).toBe(t('captcha_wrong'));
    expect(shouldReloadCaptcha(createApiError('CAPTCHA_WRONG', 'x'))).toBe(true);
  });
});
