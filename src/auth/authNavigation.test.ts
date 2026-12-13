import { apiErrorFromGraphql, apiErrorFromHttp, createApiError } from '../api/errors';
import { setLocaleForTests, t } from '../i18n';
import type { AuthResponse } from '../api/types';
import {
  authErrorMessage,
  navigateAfterAuth,
  navigateAfterLogout,
  shouldCloseCaptchaModalOnError,
  shouldReloadCaptcha,
} from './authNavigation';
import type { NavigateFn } from '../navigation/types';

function authRes(partial: { emailVerified: boolean; email?: string }): AuthResponse {
  return {
    token: 't',
    humanPass: 'h',
    user: {
      id: '1',
      email: partial.email ?? 'a@b.co',
      name: 'A',
      role: 'BUYER',
      emailVerified: partial.emailVerified,
      isOAuthOnly: false,
      isActive: true,
    },
  };
}

describe('navigateAfterAuth', () => {
  it('email no verificado → verificarEmail con email', () => {
    const onNavigate = jest.fn() as jest.MockedFunction<NavigateFn>;
    navigateAfterAuth(onNavigate, authRes({ emailVerified: false, email: 'nuevo@kmcero.app' }));
    expect(onNavigate).toHaveBeenCalledWith('verificarEmail', { email: 'nuevo@kmcero.app' });
    expect(onNavigate).not.toHaveBeenCalledWith('shop');
  });

  it('email verificado → shop', () => {
    const onNavigate = jest.fn() as jest.MockedFunction<NavigateFn>;
    navigateAfterAuth(onNavigate, authRes({ emailVerified: true }));
    expect(onNavigate).toHaveBeenCalledWith('shop');
  });
});

describe('navigateAfterLogout', () => {
  it('C21 navega a login (no shop)', () => {
    const onNavigate = jest.fn() as jest.MockedFunction<NavigateFn>;
    navigateAfterLogout(onNavigate);
    expect(onNavigate).toHaveBeenCalledTimes(1);
    expect(onNavigate).toHaveBeenCalledWith('login');
    expect(onNavigate).not.toHaveBeenCalledWith('shop');
  });
});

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

describe('shouldCloseCaptchaModalOnError (C5)', () => {
  it('error captcha → no cierra (reload SVG en modal)', () => {
    expect(shouldCloseCaptchaModalOnError(createApiError('CAPTCHA_WRONG', 'x'))).toBe(false);
    expect(shouldCloseCaptchaModalOnError(createApiError('CAPTCHA_REGENERATE', 'x'))).toBe(false);
    expect(shouldCloseCaptchaModalOnError(createApiError('CLIENT_OUT_OF_SYNC', 'x'))).toBe(false);
    expect(shouldCloseCaptchaModalOnError(createApiError('BAD_USER_INPUT', 'x'))).toBe(false);
  });

  it('error no-captcha → cierra modal + feedback form', () => {
    expect(
      shouldCloseCaptchaModalOnError(
        apiErrorFromGraphql({
          message: 'Credenciales inválidas.',
          extensions: { code: 'UNAUTHENTICATED' },
        }),
      ),
    ).toBe(true);
    expect(shouldCloseCaptchaModalOnError(createApiError('ACCOUNT_BANNED', 'ban'))).toBe(true);
    expect(shouldCloseCaptchaModalOnError(createApiError('NETWORK_ERROR', 'offline'))).toBe(true);
    expect(shouldCloseCaptchaModalOnError(new Error('boom'))).toBe(true);
  });
});
