/**
 * Helpers de navegación post-auth / errores de sesión (02 §3.5).
 */

import { ApiError } from '../api/errors';
import type { AuthResponse, BanStatusResponse } from '../api/types';
import type { NavigateFn, ScreenParams } from '../navigation/types';

export function navigateAfterAuth(onNavigate: NavigateFn, res: AuthResponse): void {
  if (res.user && res.user.emailVerified === false) {
    onNavigate('verificarEmail');
    return;
  }
  onNavigate('shop');
}

export function banParamsFromError(err: ApiError): ScreenParams['cuentaSuspendida'] {
  return {
    reason: err.ban?.reason ?? err.message,
    permanent: err.ban?.permanent,
    expiresAt: err.ban?.expiresAt,
  };
}

export function banParamsFromStatus(ban: BanStatusResponse): ScreenParams['cuentaSuspendida'] {
  return {
    reason: ban.reason,
    permanent: ban.permanent,
    expiresAt: ban.expiresAt,
    contact: ban.contact,
  };
}

/** Mensaje de error de captcha / sync para Alert. */
export function authErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'CAPTCHA_WRONG') return 'Código incorrecto. Se cargó uno nuevo.';
    if (err.code === 'CAPTCHA_REGENERATE') return 'El código caducó. Se cargó uno nuevo.';
    if (err.code === 'CLIENT_OUT_OF_SYNC') {
      return 'Sesión de seguridad desincronizada. Se pidió un captcha nuevo; vuelve a intentar.';
    }
    if (err.code === 'REGISTRATION_DISABLED') {
      return 'El registro público está temporalmente cerrado.';
    }
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return 'Error desconocido';
}

export function shouldReloadCaptcha(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === 'CAPTCHA_WRONG' ||
      err.code === 'CAPTCHA_REGENERATE' ||
      err.code === 'CLIENT_OUT_OF_SYNC' ||
      err.code === 'BAD_USER_INPUT')
  );
}
