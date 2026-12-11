const mockGraphqlRequest = jest.fn();
jest.mock('./graphqlClient', () => ({
  graphqlRequest: (...args: unknown[]) => mockGraphqlRequest(...args),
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
  });

  it('isOAuthOnlyAccount detecta cuentas solo-Google', () => {
    expect(isOAuthOnlyAccount(user({ isOAuthOnly: true }))).toBe(true);
    expect(isOAuthOnlyAccount(user({ isOAuthOnly: false }))).toBe(false);
    expect(isOAuthOnlyAccount(null)).toBe(false);
  });
});
