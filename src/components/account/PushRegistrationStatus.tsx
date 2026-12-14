import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t, type I18nKey } from '../../i18n';
import {
  hydratePushRegistrationStatus,
  resolvePushRegistrationUiState,
  subscribePushRegistrationStatus,
  type PushRegistrationSnapshot,
  type PushRegistrationUiState,
} from '../../lib/notifications/pushRegistration';
import { logError } from '../../telemetry/logger';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';

const STATUS_COPY: Record<PushRegistrationUiState, I18nKey> = {
  pending: 'account_push_pending',
  flag_off: 'account_push_flag_off',
  permission_denied: 'account_push_permission_denied',
  registered: 'account_push_registered',
  local_only: 'account_push_local_only',
  error: 'account_push_error',
  idle: 'account_push_not_registered',
};

/** Estado del último registro; no expone los valores de los tokens. */
export function PushRegistrationStatus() {
  const { colors } = useTheme();
  const [snapshot, setSnapshot] = useState<PushRegistrationSnapshot | null>(null);

  useEffect(() => {
    const unsubscribe = subscribePushRegistrationStatus(setSnapshot);
    void hydratePushRegistrationStatus().catch((err) => logError(err, 'push.status.hydrate'));
    return unsubscribe;
  }, []);

  const state = snapshot ? resolvePushRegistrationUiState(snapshot) : 'pending';
  const checking = !snapshot || snapshot.pending || snapshot.updatedAt === null;

  return (
    <View style={styles.wrap} testID="account-push-registration">
      <Text style={[styles.title, { color: colors.foreground }]}>
        {t('account_push_section')}
      </Text>
      <Text
        style={[styles.body, { color: colors.foreground }]}
        accessibilityLiveRegion="polite"
        testID="updates-push-registration-status"
      >
        {t(STATUS_COPY[state])}
      </Text>
      <Text
        style={[styles.body, { color: colors.mutedForeground }]}
        testID="updates-push-device-token-status"
      >
        {t('account_push_device_token_label')}:{' '}
        {checking
          ? t('account_push_device_token_checking')
          : t(snapshot?.hasDeviceToken
              ? 'account_push_device_token_available'
              : 'account_push_device_token_unavailable')}
      </Text>
      {!checking && snapshot?.registeredProvider ? (
        <Text
          style={[styles.body, { color: colors.mutedForeground }]}
          testID="updates-push-provider-status"
        >
          {t('account_push_provider_label')}: {snapshot.registeredProvider}
        </Text>
      ) : null}
      {snapshot?.lastError ? (
        <Text
          style={[styles.body, { color: colors.mutedForeground }]}
          testID="updates-push-last-error"
        >
          {t('account_push_last_error_label')}: {snapshot.lastError}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4, marginTop: 8 },
  title: { fontFamily: fonts.medium, fontSize: 13, lineHeight: 18 },
  body: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
});
