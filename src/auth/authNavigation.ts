/**
 * Helpers de navegación post-auth / errores de sesión (02 §3.5).
 */

import { ApiError, isUserFacingServerMessage } from '../api/errors';
import type { AuthResponse, BanStatusResponse } from '../api/types';
import { t, userErrorMessage } from '../i18n';
import type { NavigateFn, ScreenParams } from '../navigation/types';

/**
 * Post-login/registro:
 * - email no verificado → misma UI que «Verificar» (banner P5.1 sigue de respaldo en el shell)
 * - verificado → tienda
 */
export function navigateAfterAuth(onNavigate: NavigateFn, res: AuthResponse): void {
  if (res.user && res.user.emailVerified === false) {
    onNavigate('verificarEmail', {
      email: typeof res.user.email === 'string' ? res.user.email : undefined,
    });
    return;
  }
  onNavigate('shop');
}

/** C21: tras logout voluntario → login (no shop anónimo / tabs). */
export function navigateAfterLogout(onNavigate: NavigateFn): void {
  onNavigate('login');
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

/** Mensaje de error de captcha / sync / credenciales para Alert (sin códigos HTTP ni GraphQL). */
export function authErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'CAPTCHA_WRONG' || err.code === 'CAPTCHA_REGENERATE') {
      return t('captcha_wrong');
    }
    if (err.code === 'REGISTRATION_DISABLED') {
      return t('register_closed_body');
    }
    // Login/registro con 401: mensaje del servidor o i18n — nunca "401" / UNAUTHENTICATED.
    if (err.code === 'UNAUTHENTICATED') {
      if (isUserFacingServerMessage(err.message, err.serverCode)) {
        return err.message.trim();
      }
      return t('login_invalid_credentials');
    }
  }
  return userErrorMessage(err);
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

/**
 * C5 / paridad web `onError`: si **no** es error de captcha → cerrar modal + feedback en form.
 * Si es captcha → mantener modal abierto (y regenerar SVG en CaptchaVerifyModal).
 */
export function shouldCloseCaptchaModalOnError(err: unknown): boolean {
  return !shouldReloadCaptcha(err);
}
