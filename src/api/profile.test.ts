const mockGraphqlRequest = jest.fn();
const mockClearStoredCredentials = jest.fn(async () => undefined);
jest.mock('./graphqlClient', () => ({
  graphqlRequest: (...args: unknown[]) => mockGraphqlRequest(...args),
}));
jest.mock('../security/secureStorage', () => ({
  secureStorage: {
    clearStoredCredentials: () => mockClearStoredCredentials(),
  },
}));

import { changePassword, isOAuthOnlyAccount, updateProfile } from './profile';
import type { User } from './types';

function user(partial: Partial<User> = {}): User {
  return {
    id: 'u1',
    email: 'a@b.c',
    name: 'Ada',
    role: 'BUYER',
    emailVerified: true,
    isOAuthOnly: false,
    isActive: true,
    ...partial,
  };
}

describe('profile P9', () => {
  beforeEach(() => {
    mockGraphqlRequest.mockReset();
    mockClearStoredCredentials.mockReset();
    mockClearStoredCredentials.mockResolvedValue(undefined);
  });

  it('updateProfile envía name/avatar', async () => {
    const next = user({ name: 'Ada L.', avatar: '/api/media/avatars/x.jpg' });
    mockGraphqlRequest.mockResolvedValueOnce({ updateProfile: next });

    const res = await updateProfile({ name: 'Ada L.', avatar: '/api/media/avatars/x.jpg' });

    expect(res.name).toBe('Ada L.');
    expect(mockGraphqlRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        operationName: 'UpdateProfile',
        variables: { name: 'Ada L.', avatar: '/api/media/avatars/x.jpg' },
      }),
    );
  });

  it('changePassword llama mutation y normaliza a boolean', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ changePassword: true });
    await expect(
      changePassword({ currentPassword: 'Oldpass1', newPassword: 'Newpass2' }),
    ).resolves.toBe(true);

    expect(mockGraphqlRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        operationName: 'ChangePassword',
        variables: { currentPassword: 'Oldpass1', newPassword: 'Newpass2' },
      }),
    );
    // La contraseña guardada para relogin automático quedó obsoleta.
    expect(mockClearStoredCredentials).toHaveBeenCalledTimes(1);
  });

  it('changePassword rechazado no borra credenciales guardadas', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ changePassword: false });
    await expect(
      changePassword({ currentPassword: 'Oldpass1', newPassword: 'Newpass2' }),
    ).resolves.toBe(false);
    expect(mockClearStoredCredentials).not.toHaveBeenCalled();
  });

  it('isOAuthOnlyAccount detecta cuentas solo-Google', () => {
    expect(isOAuthOnlyAccount(user({ isOAuthOnly: true }))).toBe(true);
    expect(isOAuthOnlyAccount(user({ isOAuthOnly: false }))).toBe(false);
    expect(isOAuthOnlyAccount(null)).toBe(false);
  });
});
