/**
 * Perfil de comprador: updateProfile (avatar tras upload-image).
 */

import { graphqlRequest } from './graphqlClient';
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
