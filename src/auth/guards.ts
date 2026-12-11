/**
 * Guards de sesión / pantallas (03 §5.7 sin expo-router).
 * La navegación real vive en App.tsx; estos helpers centralizan la política.
 */

import { requireLoginForShop } from '../api/config';
import type { User } from '../api/types';
import type { AuthStatus, BanInfo } from './AuthContext';

export type SessionSnapshot = {
  status: AuthStatus;
  user: User | null;
  hasToken: boolean;
  emailVerified: boolean;
  banInfo: BanInfo | null;
};

/** Tienda “completa” (acciones autenticadas): sesión + email verificado + no banned. */
export function canAccessShop(session: SessionSnapshot): boolean {
  return (
    session.status === 'authenticated' &&
    session.hasToken &&
    session.emailVerified &&
    !session.banInfo?.banned
  );
}

/** Browse demo de tienda sin login (UI mock hasta 04). */
export function canBrowseShopDemo(session: SessionSnapshot): boolean {
  return session.status !== 'banned' && session.status !== 'loading';
}

export function canAccessVerifyEmail(session: SessionSnapshot): boolean {
  return session.hasToken && !session.emailVerified && session.status !== 'banned';
}

export function requiresLogin(session: SessionSnapshot): boolean {
  return session.status === 'unauthenticated' || (!session.hasToken && session.status !== 'banned');
}

export function isBanned(session: SessionSnapshot): boolean {
  return session.status === 'banned' || Boolean(session.banInfo?.banned);
}

/**
 * Destino principal tras hidratar (deep links se aplican aparte).
 * - banned → cuentaSuspendida
 * - sesión sin email → verificarEmail
 * - requireLoginForShop (default true) + anónimo → login
 * - autenticado (o shop público explícito) → shop
 */
export function resolveBootScreen(
  session: SessionSnapshot,
): 'login' | 'shop' | 'verificarEmail' | 'cuentaSuspendida' {
  if (isBanned(session)) return 'cuentaSuspendida';
  if (session.hasToken && session.status === 'authenticated' && !session.emailVerified) {
    return 'verificarEmail';
  }
  if (requireLoginForShop() && requiresLogin(session)) return 'login';
  return 'shop';
}
