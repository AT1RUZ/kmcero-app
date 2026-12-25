/**
 * Perfil de comprador (P9): updateProfile (avatar tras upload-image) + changePassword.
 * Cuentas solo-Google (`isOAuthOnly`): no hay contraseña local → UI informativa, sin mutation.
 */

import { graphqlRequest } from './graphqlClient';
import { secureStorage } from '../security/secureStorage';
import type { User } from './types';

const UPDATE_PROFILE = `
  mutation UpdateProfile($name: String, $avatar: String) {
    updateProfile(name: $name, avatar: $avatar) {
      id
      email
      name
      role
      emailVerified
      avatar
    }
  }
`;

const CHANGE_PASSWORD = `
  mutation ChangePassword($currentPassword: String!, $newPassword: String!) {
    changePassword(currentPassword: $currentPassword, newPassword: $newPassword)
  }
`;

export async function updateProfile(input: {
  name?: string;
  avatar?: string;
}): Promise<User> {
  const data = await graphqlRequest<{ updateProfile: User }>({
    query: UPDATE_PROFILE,
    operationName: 'UpdateProfile',
    variables: input,
  });
  return data.updateProfile;
}

/**
 * Cambia la contraseña del buyer. El backend valida política (≥8, letra + dígito)
 * e incrementa `authVersion` (puede invalidar la sesión actual).
 */
export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<boolean> {
  const data = await graphqlRequest<{ changePassword: unknown }>({
    query: CHANGE_PASSWORD,
    operationName: 'ChangePassword',
    variables: {
      currentPassword: input.currentPassword,
      newPassword: input.newPassword,
    },
  });
  const ok = Boolean(data.changePassword);
  if (ok) {
    // La contraseña guardada para relogin automático quedó obsoleta.
    await secureStorage.clearStoredCredentials().catch(() => undefined);
  }
  return ok;
}

/** Cuenta creada solo con Google (sin password local). */
export function isOAuthOnlyAccount(user: User | null | undefined): boolean {
  return Boolean(user?.isOAuthOnly);
}
