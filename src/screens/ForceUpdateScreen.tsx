/**
 * Bloqueo fuerte / aviso de force-update (05 §7.1 + C9).
 * Soft: botón «Continuar». Hard: solo actualizar (sin bypass).
 * Muestra versión actual vs destino; descarga vía URL externa (sin APK FileSystem).
 */

import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { UpdatesPanel, UpdateVersionCompare } from '../components/account/UpdatesPanel';
import { Button } from '../components/ui/Button';
import { t } from '../i18n';
import {
  getAppDeploymentVersion,
  getInstalledAppVersion,
} from '../lib/updates/otaUpdates';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { type ColorTokens, radius } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

const DEFAULT_UPDATE_URL = 'https://www.kmcero.cu/api/app/download';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['forceUpdate'];
  /** Tras soft-warn, continuar al boot normal. */
  onContinue?: () => void;
};

/** Solo https: la URL llega del servidor y no debe abrir esquemas arbitrarios. */
function safeUpdateUrl(raw?: string): string {
  const url = raw?.trim();
  return url && /^https:\/\//i.test(url) ? url : DEFAULT_UPDATE_URL;
}

export function ForceUpdateScreen({ onNavigate, params, onContinue }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const hard = Boolean(params?.forceUpdate);
  const updateUrl = safeUpdateUrl(params?.updateUrl);
  const installed = getInstalledAppVersion();
  const current = {
    name: params?.currentVersionName?.trim() || getAppDeploymentVersion(),
    code:
      typeof params?.currentVersionCode === 'number'
        ? params.currentVersionCode
        : installed.code,
  };
  const target = {
    name: params?.latestVersionName,
    code: params?.latestVersionCode,
  };
  const message =
    params?.message?.trim() || (hard ? t('force_update_hard_msg') : t('force_update_soft_msg'));

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.card}>
        <View style={[styles.iconWrap, hard ? styles.iconHard : styles.iconSoft]}>
          <Ionicons
            name={hard ? 'cloud-download-outline' : 'information-circle-outline'}
            size={36}
            color={hard ? '#B91C1C' : '#0369A1'}
          />
        </View>
        <Text style={styles.title}>
          {hard ? t('force_update_hard_title') : t('force_update_soft_title')}
        </Text>
        <Text style={styles.subtitle}>{message}</Text>

        <UpdateVersionCompare current={current} target={target} testID="force-update-versions" />

        <UpdatesPanel target={target} showOtaControls={false} showOtaLimits={false} />
        {!hard ? (
          <Button
            variant="outline"
            onPress={() => {
              if (onContinue) onContinue();
              else onNavigate('shop');
            }}
            testID="force-update-continue"
          >
            {t('common_continue')}
          </Button>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'center',
      padding: spacing.lg,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing['2xl'],
      gap: 12,
      alignItems: 'center',
      maxWidth: 420,
      width: '100%',
      alignSelf: 'center',
    },
    iconWrap: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    iconHard: { backgroundColor: colors.muted },
    iconSoft: { backgroundColor: '#E0F2FE' },
    title: {
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.foreground,
      textAlign: 'center',
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.mutedForeground,
      textAlign: 'center',
      lineHeight: 20,
    },
    pathNote: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      textAlign: 'center',
      lineHeight: 17,
    },
  });
}
