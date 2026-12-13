/**
 * Flujo UI del botón «Buscar actualizaciones» (settings + pantallas auth sin sesión).
 * Misma lógica que AccountSettingsPanel: check → fetch → confirm/toast → reload opcional.
 */

import { t } from '../../i18n';
import { showConfirmDialog, showMessageToast } from '../feedback';
import { logError } from '../../telemetry/logger';
import { checkAndFetchOtaUpdate, reloadAfterOtaUpdate } from './otaUpdates';

export type PromptManualOtaOptions = {
  /**
   * Si hay update descargada:
   * - `confirm` (default): diálogo para reiniciar
   * - `toast`: toast + reinicio automático (gesto secreto login)
   */
  onAvailable?: 'confirm' | 'toast';
};

/** Comprueba OTA, descarga si hay update y muestra feedback. No requiere sesión. */
export async function promptManualOtaUpdate(
  options?: PromptManualOtaOptions,
): Promise<void> {
  const onAvailable = options?.onAvailable ?? 'confirm';
  try {
    const result = await checkAndFetchOtaUpdate();
    if (result.status === 'disabled') {
      showMessageToast(t('updates_ota_disabled'), 'info');
      return;
    }
    if (result.status === 'up_to_date') {
      showMessageToast(t('updates_ota_up_to_date'), 'success');
      return;
    }
    if (result.status === 'error') {
      showMessageToast(t('updates_ota_failed'), 'error');
      return;
    }
    if (onAvailable === 'toast') {
      showMessageToast(t('updates_ota_available_body'), 'success');
      try {
        await reloadAfterOtaUpdate();
      } catch (err) {
        logError(err, 'ota.reload');
        showMessageToast(t('updates_ota_failed'), 'error');
      }
      return;
    }
    showConfirmDialog({
      title: t('updates_title'),
      message: t('updates_ota_available_body'),
      confirmLabel: t('updates_ota_reload'),
      testID: 'ota-update-confirm',
      onConfirm: () => {
        void reloadAfterOtaUpdate().catch((err) => {
          logError(err, 'ota.reload');
          showMessageToast(t('updates_ota_failed'), 'error');
        });
      },
    });
  } catch (err) {
    logError(err, 'ota.check');
    showMessageToast(t('updates_ota_failed'), 'error');
  }
}
