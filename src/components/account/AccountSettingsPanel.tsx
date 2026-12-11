/**
 * Pantalla hija hub Más → Configuración (versión / OTA / tema). Ownership P10 + C9 + C10.
 */

import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/Button';
import { ThemeToggle } from '../theme/ThemeToggle';
import { UpdatesPanel } from './UpdatesPanel';
import { t } from '../../i18n';
import { checkAndFetchOtaUpdate, reloadAfterOtaUpdate } from '../../lib/updates/otaUpdates';
import { logError } from '../../telemetry/logger';
import { useTheme } from '../../theme/ThemeProvider';
import { radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export function AccountSettingsPanel() {
  const { colors } = useTheme();
  const [otaBusy, setOtaBusy] = useState(false);

  const onCheckOta = () => {
    if (otaBusy) return;
    setOtaBusy(true);
    void (async () => {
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
                logError(err, 'account.ota.reload');
                Alert.alert(t('updates_title'), t('updates_ota_failed'));
              });
            },
          },
        ]);
      } catch (err) {
        logError(err, 'account.ota');
        Alert.alert(t('updates_title'), t('updates_ota_failed'));
      } finally {
        setOtaBusy(false);
      }
    })();
  };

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
});
