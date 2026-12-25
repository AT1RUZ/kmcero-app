/**
 * Relogin automático al caducar la sesión (JWT oficial de 24 h):
 * pide solo el captcha y rehace el login con las credenciales guardadas en
 * SecureStore (Keystore/Keychain), sin la pantalla «Sesión no válida» ni
 * volver a escribir correo/contraseña.
 *
 * Reutiliza `CaptchaVerifyModal` (recarga de SVG y errores de captcha) con
 * textos propios. Si se cancela o las credenciales guardadas ya no sirven,
 * `AuthContext` cae al login manual con aviso y correo precargado.
 */

import React, { useCallback } from 'react';
import { ApiError } from '../../api/errors';
import type { AuthResponse } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { authErrorMessage } from '../../auth/authNavigation';
import { t } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { CaptchaVerifyModal, type CaptchaVerifyPayload } from './CaptchaVerifyModal';

type Props = {
  visible: boolean;
  /** Sesión restaurada: el App decide si conserva la ruta actual o navega. */
  onReloggedIn: (res: AuthResponse) => void;
};

export function SessionReloginModal({ visible, onReloggedIn }: Props) {
  const { reloginWithCaptcha, cancelRelogin } = useAuth();

  const onConfirm = useCallback(
    async (payload: CaptchaVerifyPayload) => {
      const res = await reloginWithCaptcha(payload.svgCaptchaId, payload.svgCaptchaAnswer);
      onReloggedIn(res);
    },
    [onReloggedIn, reloginWithCaptcha],
  );

  const onError = useCallback((err: unknown) => {
    // Ban / credenciales rechazadas / correo sin verificar ya cambian la ruta
    // desde AuthContext; solo se muestra feedback para el resto (red, etc.).
    if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') return;
    showMessageToast(authErrorMessage(err), 'error');
  }, []);

  return (
    <CaptchaVerifyModal
      visible={visible}
      purpose="login"
      title={t('session_relogin_title')}
      description={t('session_relogin_desc')}
      onClose={cancelRelogin}
      onConfirm={onConfirm}
      onError={onError}
      testIDPrefix="session-relogin-captcha-modal"
    />
  );
}
