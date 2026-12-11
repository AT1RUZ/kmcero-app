/**
 * Helpers C16: toast / Alert con mensaje ya mapeado vía `userErrorMessage`.
 */

import { Alert } from 'react-native';
import { t, userErrorMessage, type I18nKey } from '../../i18n';
import { es } from '../../i18n/es';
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

/** Alert nativo: título = clave i18n o texto libre + mensaje del error. */
export function showErrorAlert(
  titleKeyOrText: I18nKey | string,
  err: unknown,
  fallbackKey: I18nKey = 'error_generic',
): void {
  Alert.alert(resolveTitle(titleKeyOrText), userErrorMessage(err, fallbackKey));
}

/** Variante explícita: título ya traducido. */
export function showErrorAlertText(
  title: string,
  err: unknown,
  fallbackKey: I18nKey = 'error_generic',
): void {
  Alert.alert(title, userErrorMessage(err, fallbackKey));
}
