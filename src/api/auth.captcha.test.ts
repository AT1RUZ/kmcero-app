/**
 * Captcha purpose=login es público en el servidor (guía 01), pero la app oficial
 * envía x-dp tras atestar (guía 02/04) para alinear binding UA/fp con el login.
 */

const mockEnsureFreshDevicePass = jest.fn(async (..._args: unknown[]) => 'dp');
const mockOpaqueMutation = jest.fn();
const mockApiRequest = jest.fn();
const mockGetStoredCredentials = jest.fn();
const mockSetStoredCredentials = jest.fn();
const mockClearStoredCredentials = jest.fn();
const mockSetJwt = jest.fn();
const mockSetHumanPass = jest.fn();
const mockSetUserJson = jest.fn();
const mockSetRefreshToken = jest.fn();
const mockClearAuthSession = jest.fn();

jest.mock('./httpClient', () => ({
  apiRequestJson: jest.fn(),
  apiRequest: (...args: unknown[]) => mockApiRequest(...args),
}));
jest.mock('./graphqlClient', () => ({
  graphqlRequest: jest.fn(),
  opaqueMutation: (...args: unknown[]) => mockOpaqueMutation(...args),
}));
jest.mock('./attest', () => ({
  ensureFreshDevicePass: (...args: unknown[]) => mockEnsureFreshDevicePass(...args),
}));
jest.mock('../security/secureStorage', () => ({
  secureStorage: {
    getStoredCredentials: (...args: unknown[]) => mockGetStoredCredentials(...args),
    setStoredCredentials: (...args: unknown[]) => mockSetStoredCredentials(...args),
    clearStoredCredentials: (...args: unknown[]) => mockClearStoredCredentials(...args),
    setJwt: (...args: unknown[]) => mockSetJwt(...args),
    setHumanPass: (...args: unknown[]) => mockSetHumanPass(...args),
    setUserJson: (...args: unknown[]) => mockSetUserJson(...args),
    setRefreshToken: (...args: unknown[]) => mockSetRefreshToken(...args),
    clearAuthSession: (...args: unknown[]) => mockClearAuthSession(...args),
  },
  isJwtExpiring: () => false,
}));

import { apiRequestJson } from './httpClient';
import {
  fetchCaptcha,
  forgotPassword,
  isValidRecoveryEmail,
  logout,
  reloginWithStoredCredentials,
} from './auth';
import { ApiError, createApiError } from './errors';

const mockApiRequestJson = apiRequestJson as jest.MockedFunction<typeof apiRequestJson>;

describe('forgotPassword', () => {
  beforeEach(() => {
    mockApiRequestJson.mockReset();
    mockApiRequestJson.mockResolvedValue({
      ok: true,
      message: 'Si el correo está registrado…',
    });
  });

  it('envía mobile:true y withDevicePass (binding captcha ↔ dispositivo)', async () => {
    await forgotPassword({
      email: ' User@Example.com ',
      svgCaptchaId: 'cid-1',
      svgCaptchaAnswer: ' ab ',
    });
    expect(mockApiRequestJson).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'POST',
        path: '/api/auth/forgot-password',
        withAuth: false,
        withDevicePass: true,
        body: JSON.stringify({
          email: 'user@example.com',
          svgCaptchaId: 'cid-1',
          svgCaptchaAnswer: 'ab',
          mobile: true,
        }),
      }),
    );
  });
});

describe('isValidRecoveryEmail', () => {
  it('acepta correos simples y rechaza vacíos o mal formados', () => {
    expect(isValidRecoveryEmail('a@b.co')).toBe(true);
    expect(isValidRecoveryEmail('  A@B.CO  ')).toBe(true);
    expect(isValidRecoveryEmail('')).toBe(false);
    expect(isValidRecoveryEmail('nope')).toBe(false);
    expect(isValidRecoveryEmail('a@b')).toBe(false);
  });
});

describe('reloginWithStoredCredentials', () => {
  const authRes = {
    token: 'jwt-1',
    humanPass: 'hp-1',
    user: {
      id: 'u1',
      email: 'ana@kmcero.cu',
      name: 'Ana',
      role: 'BUYER' as const,
      emailVerified: true,
      isOAuthOnly: false,
      isActive: true,
    },
  };

  beforeEach(() => {
    mockOpaqueMutation.mockReset();
    mockGetStoredCredentials.mockReset();
    mockSetStoredCredentials.mockReset();
    mockClearStoredCredentials.mockReset();
    mockSetJwt.mockReset();
    mockSetHumanPass.mockReset();
    mockSetUserJson.mockReset();
    mockSetRefreshToken.mockReset();
    mockClearAuthSession.mockReset();
  });

  it('sin credenciales guardadas rechaza UNAUTHENTICATED sin llamar al servidor', async () => {
    mockGetStoredCredentials.mockResolvedValueOnce(null);
    await expect(
      reloginWithStoredCredentials({ svgCaptchaId: 'cid-1', svgCaptchaAnswer: 'AB12' }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(mockOpaqueMutation).not.toHaveBeenCalled();
  });

  it('con credenciales guardadas rehace login enviando solo el captcha nuevo', async () => {
    mockGetStoredCredentials.mockResolvedValueOnce({
      email: 'ana@kmcero.cu',
      password: 'Secret1',
    });
    mockOpaqueMutation.mockResolvedValueOnce(authRes);

    const res = await reloginWithStoredCredentials({
      svgCaptchaId: ' cid-9 ',
      svgCaptchaAnswer: ' AB12 ',
    });

    expect(res.token).toBe('jwt-1');
    expect(mockOpaqueMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'login',
        key: 'cid-9',
        payload: expect.objectContaining({
          email: 'ana@kmcero.cu',
          password: 'Secret1',
          svgCaptchaId: 'cid-9',
          svgCaptchaAnswer: 'AB12',
          mobile: true,
        }),
      }),
    );
    expect(mockSetJwt).toHaveBeenCalledWith('jwt-1');
    expect(mockSetStoredCredentials).toHaveBeenCalledWith({
      email: 'ana@kmcero.cu',
      password: 'Secret1',
    });
    expect(mockClearStoredCredentials).not.toHaveBeenCalled();
  });

  it('captcha incorrecto propaga CAPTCHA_WRONG y conserva las credenciales', async () => {
    mockGetStoredCredentials.mockResolvedValueOnce({
      email: 'ana@kmcero.cu',
      password: 'Secret1',
    });
    mockOpaqueMutation.mockRejectedValueOnce(createApiError('CAPTCHA_WRONG', 'captcha'));

    await expect(
      reloginWithStoredCredentials({ svgCaptchaId: 'cid-1', svgCaptchaAnswer: 'XXXX' }),
    ).rejects.toMatchObject({ code: 'CAPTCHA_WRONG' });
    expect(mockClearStoredCredentials).not.toHaveBeenCalled();
    expect(mockSetStoredCredentials).not.toHaveBeenCalled();
  });

  it('contraseña rechazada (UNAUTHENTICATED) limpia las credenciales guardadas', async () => {
    mockGetStoredCredentials.mockResolvedValueOnce({
      email: 'ana@kmcero.cu',
      password: 'Oldpass1',
    });
    mockOpaqueMutation.mockRejectedValueOnce(
      createApiError('UNAUTHENTICATED', 'Credenciales inválidas.'),
    );

    await expect(
      reloginWithStoredCredentials({ svgCaptchaId: 'cid-1', svgCaptchaAnswer: 'AB12' }),
    ).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    expect(mockClearStoredCredentials).toHaveBeenCalledTimes(1);
    expect(mockSetStoredCredentials).not.toHaveBeenCalled();
  });
});

describe('logout con credenciales guardadas', () => {
  it('limpia la sesión y también las credenciales de relogin', async () => {
    mockApiRequest.mockReset();
    mockClearAuthSession.mockReset();
    mockClearStoredCredentials.mockReset();
    mockApiRequest.mockResolvedValueOnce({ ok: true });

    await logout();

    expect(mockApiRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: 'DELETE',
        withAuth: true,
        suppressUnauthorizedHandler: true,
      }),
    );
    expect(mockClearAuthSession).toHaveBeenCalledTimes(1);
    expect(mockClearStoredCredentials).toHaveBeenCalledTimes(1);
  });
});

describe('fetchCaptcha', () => {
  beforeEach(() => {
    mockApiRequestJson.mockReset();
    mockEnsureFreshDevicePass.mockReset();
    mockEnsureFreshDevicePass.mockResolvedValue('dp');
    mockApiRequestJson.mockResolvedValue({
      captchaId: 'cid-1',
      svg: '<svg></svg>',
    });
  });

  it('purpose=login envía withDevicePass (app oficial atestada)', async () => {
    await fetchCaptcha('login');
    expect(mockEnsureFreshDevicePass).toHaveBeenCalledWith(false);
    expect(mockApiRequestJson).toHaveBeenCalledWith(
      expect.objectContaining({
        pathKind: 'captcha',
        query: { purpose: 'login' },
        withAuth: false,
        withDevicePass: true,
      }),
    );
  });

  it('otro purpose también exige withDevicePass', async () => {
    await fetchCaptcha('renew');
    expect(mockApiRequestJson).toHaveBeenCalledWith(
      expect.objectContaining({
        pathKind: 'captcha',
        query: { purpose: 'renew' },
        withAuth: false,
        withDevicePass: true,
      }),
    );
  });

  it('falla de attest etiqueta captchaLoadStep=attest y no llama al GET', async () => {
    const err = new ApiError({
      code: 'BAD_REQUEST_EMPTY',
      message: 'HTTP 400',
      action: 'checkClockAndReattest',
      httpStatus: 400,
    });
    mockEnsureFreshDevicePass.mockRejectedValueOnce(err);
    await expect(fetchCaptcha('login')).rejects.toBe(err);
    expect((err as { captchaLoadStep?: string }).captchaLoadStep).toBe('attest');
    expect(mockApiRequestJson).not.toHaveBeenCalled();
  });

  it('falla del GET SVG etiqueta captchaLoadStep=challenge', async () => {
    const err = new ApiError({
      code: 'BAD_REQUEST_EMPTY',
      message: 'HTTP 400',
      action: 'checkClockAndReattest',
      httpStatus: 400,
    });
    mockApiRequestJson.mockRejectedValueOnce(err);
    await expect(fetchCaptcha('login')).rejects.toBe(err);
    expect((err as { captchaLoadStep?: string }).captchaLoadStep).toBe('challenge');
  });
});
