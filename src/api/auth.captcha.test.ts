/**
 * Captcha purpose=login es público en el servidor (guía 01), pero la app oficial
 * envía x-dp tras atestar (guía 02/04) para alinear binding UA/fp con el login.
 */

jest.mock('./httpClient', () => ({
  apiRequestJson: jest.fn(),
}));

import { apiRequestJson } from './httpClient';
import { fetchCaptcha } from './auth';

const mockApiRequestJson = apiRequestJson as jest.MockedFunction<typeof apiRequestJson>;

describe('fetchCaptcha', () => {
  beforeEach(() => {
    mockApiRequestJson.mockReset();
    mockApiRequestJson.mockResolvedValue({
      captchaId: 'cid-1',
      svg: '<svg></svg>',
    });
  });

  it('purpose=login envía withDevicePass (app oficial atestada)', async () => {
    await fetchCaptcha('login');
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
});
