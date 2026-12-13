/**
 * Pantalla hija hub Más → Configuración (versión / OTA / tema). Ownership P10 + C9 + C10.
 * v0.3.0: card de estado FCM/Expo Push (único cambio UI de notificaciones remotas).
 */

import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/Button';
import { ThemeToggle } from '../theme/ThemeToggle';
import { UpdatesPanel } from './UpdatesPanel';
import { t, type I18nKey } from '../../i18n';
import {
  hydratePushRegistrationStatus,
  resolvePushRegistrationUiState,
  subscribePushRegistrationStatus,
  type PushRegistrationSnapshot,
  type PushRegistrationUiState,
} from '../../lib/notifications/pushRegistration';
import { promptManualOtaUpdate } from '../../lib/updates/promptManualOtaUpdate';
import { useTheme } from '../../theme/ThemeProvider';
import { radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

const PUSH_UI_COPY: Record<PushRegistrationUiState, I18nKey> = {
  pending: 'account_push_pending',
  flag_off: 'account_push_flag_off',
  permission_denied: 'account_push_permission_denied',
  registered: 'account_push_registered',
  local_only: 'account_push_local_only',
  error: 'account_push_error',
  idle: 'account_push_pending',
};

export function AccountSettingsPanel() {
  const { colors } = useTheme();
  const [otaBusy, setOtaBusy] = useState(false);
  const [pushSnapshot, setPushSnapshot] = useState<PushRegistrationSnapshot | null>(null);

  useEffect(() => {
    void hydratePushRegistrationStatus().then(setPushSnapshot);
    return subscribePushRegistrationStatus(setPushSnapshot);
  }, []);

  const onCheckOta = () => {
    if (otaBusy) return;
    setOtaBusy(true);
    void promptManualOtaUpdate().finally(() => setOtaBusy(false));
  };

  const pushUi = pushSnapshot ? resolvePushRegistrationUiState(pushSnapshot) : 'pending';
  const showGmsNote =
    pushSnapshot?.backendRegisterEnabled &&
    pushSnapshot.granted &&
    pushSnapshot.hasExpoToken &&
    !pushSnapshot.hasDeviceToken;

  return (
    <ScrollView
      contentContainerStyle={styles.body}
      testID="account-settings-panel"
    >
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
        {t('account_section_config')}
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
        testID="account-config"
      >
        <View testID="account-version">
          <UpdatesPanel showOtaLimits />
        </View>
        <Button
          variant="outline"
          onPress={onCheckOta}
          loading={otaBusy}
          testID="account-ota-check"
        >
          {t('updates_ota_check')}
        </Button>
        <View style={styles.themeRow} testID="account-theme">
          <Text style={[styles.themeLabel, { color: colors.foreground }]}>
            {t('theme_select')}
          </Text>
          <ThemeToggle testID="account-theme-toggle" surface="default" />
        </View>
      </View>

      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
        {t('account_push_section')}
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: colors.card, borderColor: colors.border },
        ]}
        testID="account-push-registration"
      >
        <Text style={[styles.pushStatus, { color: colors.foreground }]}>
          {t(PUSH_UI_COPY[pushUi])}
        </Text>
        {showGmsNote ? (
          <Text style={[styles.pushNote, { color: colors.mutedForeground }]}>
            {t('account_push_no_gms_note')}
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: 10, paddingBottom: spacing.xl * 2 },
  sectionTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    marginTop: spacing.sm,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  card: {
    borderRadius: radius.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: 10,
  },
  themeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 40,
  },
  themeLabel: {
    fontFamily: fonts.medium,
    fontSize: 14,
    flexShrink: 1,
  },
  pushStatus: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  pushNote: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 18,
  },
});
