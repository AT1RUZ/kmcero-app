/**
 * Pantalla hija hub Más → Configuración (versión / OTA / tema / notificaciones). Ownership P10 + C9 + C10.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AppState, type AppStateStatus, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button } from '../ui/Button';
import { LanguageToggle } from '../i18n/LanguageToggle';
import { ThemeToggle } from '../theme/ThemeToggle';
import { UpdatesPanel } from './UpdatesPanel';
import { t } from '../../i18n';
import { useLocale } from '../../i18n/LocaleProvider';
import {
  enableNotificationPermission,
  getNotificationPermissionSnapshot,
  notifPermissionStatusLabelKey,
  type NotifPermissionStatus,
} from '../../lib/notifications/notificationPermission';
import { useTheme } from '../../theme/ThemeProvider';
import { radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export function AccountSettingsPanel() {
  useLocale(); // re-render inmediato al cambiar idioma
  const [notifBusy, setNotifBusy] = useState(false);
  const [notifStatus, setNotifStatus] = useState<NotifPermissionStatus | null>(null);

  const refreshNotifPermission = useCallback(() => {
    void getNotificationPermissionSnapshot().then((snap) => {
      setNotifStatus(snap.status);
    });
  }, []);

  useEffect(() => {
    refreshNotifPermission();
    const onChange = (state: AppStateStatus) => {
      if (state === 'active') refreshNotifPermission();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [refreshNotifPermission]);

  const onEnableNotifications = () => {
    if (notifBusy) return;
    setNotifBusy(true);
    void enableNotificationPermission()
      .then((snap) => setNotifStatus(snap.status))
      .catch(() => undefined)
      .finally(() => setNotifBusy(false));
  };

  const showEnableButton = notifStatus !== null && notifStatus !== 'granted';
  const { colors } = useTheme();
  const cardStyle = [
    styles.card,
    { backgroundColor: colors.card, borderColor: colors.border },
  ];

  return (
    <ScrollView
      contentContainerStyle={styles.body}
      testID="account-settings-panel"
    >
      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
        {t('account_section_appearance')}
      </Text>
      <View style={cardStyle} testID="account-theme">
        <View style={styles.themeRow}>
          <Text style={[styles.themeLabel, { color: colors.foreground }]}>
            {t('theme_select')}
          </Text>
          <ThemeToggle testID="account-theme-toggle" surface="default" />
        </View>
      </View>

      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
        {t('account_section_language')}
      </Text>
      <View style={cardStyle} testID="account-language">
        <View style={styles.themeRow}>
          <Text style={[styles.themeLabel, { color: colors.foreground }]}>
            {t('language_select')}
          </Text>
          <LanguageToggle testID="account-language-toggle" />
        </View>
      </View>

      <Text style={[styles.sectionTitle, { color: colors.mutedForeground }]}>
        {t('account_section_notifications')}
      </Text>
      <View style={cardStyle} testID="account-notif-permission">
        <View style={styles.themeRow}>
          <Text style={[styles.themeLabel, { color: colors.foreground }]}>
            {t('notif_permission_label')}
          </Text>
          <Text
            style={[styles.notifStatus, { color: colors.mutedForeground }]}
            testID="account-notif-permission-status"
          >
            {notifStatus ? t(notifPermissionStatusLabelKey(notifStatus)) : '…'}
          </Text>
        </View>
        {showEnableButton ? (
          <Button
            variant="outline"
            onPress={onEnableNotifications}
            loading={notifBusy}
            testID="account-notif-permission-enable"
          >
            {t('notif_permission_enable')}
          </Button>
        ) : null}
      </View>

      <View style={cardStyle} testID="account-version">
        <UpdatesPanel showOtaLimits showOtaControls />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: {
    paddingHorizontal: spacing.lg,
    gap: 10,
    paddingBottom: spacing.xl * 2,
  },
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
  notifStatus: {
    fontFamily: fonts.medium,
    fontSize: 14,
  },
});
