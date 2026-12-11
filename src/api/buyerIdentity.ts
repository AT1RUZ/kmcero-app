/**
 * Carnet de identidad del buyer (P5.2): mutation `setBuyerIdentityCard`.
 * Paridad web `buyer-identity-card-gate.tsx`.
 */

import { isCubanIdCardFormat } from './addressValidation';
import { createApiError } from './errors';
import { graphqlRequest } from './graphqlClient';
import { secureStorage } from '../security/secureStorage';
import type { User } from './types';

const SET_BUYER_IDENTITY_CARD = `
  mutation SetBuyerIdentityCard($identityCard: String!) {
    setBuyerIdentityCard(identityCard: $identityCard) {
      id
      email
      name
      role
      emailVerified
      isOAuthOnly
      isActive
      identityCard
    }
  }
`;

function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/** ¿Buyer autenticado sin CI registrado? */
export function needsBuyerIdentityCard(user: User | null | undefined): boolean {
  if (!user) return false;
  const role = String(user.role ?? '').toUpperCase();
  if (role && role !== 'BUYER') return false;
  const card = typeof user.identityCard === 'string' ? user.identityCard.trim() : '';
  return !card;
}

/**
 * Registra el CI del comprador. Actualiza caché local del user.
 * El servidor valida dígito / FUC si `buyerIdentityRemoteVerifyEnabled`.
 */
export async function setBuyerIdentityCard(identityCard: string): Promise<User> {
  const digits = digitsOnly(identityCard);
  if (!isCubanIdCardFormat(digits)) {
    throw createApiError('BAD_USER_INPUT', 'Carnet de identidad inválido');
  }
  const data = await graphqlRequest<{ setBuyerIdentityCard: User }>({
    query: SET_BUYER_IDENTITY_CARD,
    operationName: 'SetBuyerIdentityCard',
    variables: { identityCard: digits },
    withAuth: true,
  });
  const user = data.setBuyerIdentityCard;
  if (!user?.id) {
    throw createApiError('UNKNOWN', 'No se pudo guardar el carnet de identidad');
  }
  await secureStorage.setUserJson(user);
  return user;
}
