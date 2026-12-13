/**
 * Helpers C16: toast / confirm con mensaje ya mapeado vía `userErrorMessage`.
 */

import { t, userErrorMessage, type I18nKey } from '../../i18n';
import { es } from '../../i18n/es';
import {
  showConfirmDialog as pushConfirm,
  type ConfirmDialogRequest,
} from './confirmStore';
import { pushToast, type ToastTone } from './toastStore';

function resolveTitle(titleKeyOrText: I18nKey | string): string {
  if (Object.prototype.hasOwnProperty.call(es, titleKeyOrText)) {
    return t(titleKeyOrText as I18nKey);
  }
  return titleKeyOrText;
}

export function feedbackMessage(err: unknown, fallbackKey: I18nKey = 'error_generic'): string {
  return userErrorMessage(err, fallbackKey);
}

/** Toast no bloqueante (requiere `ToastHost` montado). */
export function showErrorToast(err: unknown, fallbackKey: I18nKey = 'error_generic'): void {
  pushToast(userErrorMessage(err, fallbackKey), { tone: 'error' });
}

export function showMessageToast(message: string, tone: ToastTone = 'info'): void {
  pushToast(message, { tone });
}

/**
 * @deprecated Prefer `showErrorToast`. Mantiene la firma antigua; ahora emite toast.
 */
export function showErrorAlert(
  titleKeyOrText: I18nKey | string,
  err: unknown,
  fallbackKey: I18nKey = 'error_generic',
): void {
  void titleKeyOrText;
  showErrorToast(err, fallbackKey);
}

/**
 * @deprecated Prefer `showErrorToast` / `showMessageToast`. Título ignorado; toast con el mensaje.
 */
export function showErrorAlertText(
  title: string,
  err: unknown,
  fallbackKey: I18nKey = 'error_generic',
): void {
  void resolveTitle(title);
  showErrorToast(err, fallbackKey);
}

/** Diálogo Maytech de confirmación (requiere `ConfirmHost` montado). */
export function showConfirmDialog(request: ConfirmDialogRequest): string {
  return pushConfirm(request);
}
