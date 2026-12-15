/**
 * Captcha purpose=login es público en el servidor (guía 01), pero la app oficial
 * envía x-dp tras atestar (guía 02/04) para alinear binding UA/fp con el login.
 */

const mockEnsureFreshDevicePass = jest.fn(async (..._args: unknown[]) => 'dp');

jest.mock('./httpClient', () => ({
  apiRequestJson: jest.fn(),
}));
jest.mock('./attest', () => ({
  ensureFreshDevicePass: (...args: unknown[]) => mockEnsureFreshDevicePass(...args),
}));

import { apiRequestJson } from './httpClient';
import { fetchCaptcha, forgotPassword, isValidRecoveryEmail } from './auth';
import { ApiError } from './errors';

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
