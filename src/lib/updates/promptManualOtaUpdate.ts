/**
 * Flujo UI del botón «Buscar actualizaciones» (settings + pantallas auth sin sesión).
 * Misma lógica que AccountSettingsPanel: check → fetch → Alert → reload opcional.
 */

import { Alert } from 'react-native';
import { t } from '../../i18n';
import { logError } from '../../telemetry/logger';
import { checkAndFetchOtaUpdate, reloadAfterOtaUpdate } from './otaUpdates';

/** Comprueba OTA, descarga si hay update y muestra Alerts. No requiere sesión. */
export async function promptManualOtaUpdate(): Promise<void> {
  try {
    const result = await checkAndFetchOtaUpdate();
    if (result.status === 'disabled') {
      Alert.alert(t('updates_title'), t('updates_ota_disabled'));
      return;
    }
    if (result.status === 'up_to_date') {
      Alert.alert(t('updates_title'), t('updates_ota_up_to_date'));
      return;
    }
    if (result.status === 'error') {
      Alert.alert(t('updates_title'), t('updates_ota_failed'));
      return;
    }
    Alert.alert(t('updates_title'), t('updates_ota_available_body'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('updates_ota_reload'),
        onPress: () => {
          void reloadAfterOtaUpdate().catch((err) => {
            logError(err, 'ota.reload');
            Alert.alert(t('updates_title'), t('updates_ota_failed'));
          });
        },
      },
    ]);
  } catch (err) {
    logError(err, 'ota.check');
    Alert.alert(t('updates_title'), t('updates_ota_failed'));
  }
}
