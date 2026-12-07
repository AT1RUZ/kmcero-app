/**
 * Bloqueo fuerte / aviso de force-update (05 §7.1).
 * Soft: botón «Continuar». Hard: solo actualizar (sin bypass).
 */

import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../components/ui/Button';
import { t } from '../i18n';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { logError } from '../telemetry/logger';
import { colors, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

const DEFAULT_UPDATE_URL = 'https://www.kmcero.cu/descargar-app';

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
  const hard = Boolean(params?.forceUpdate);
  const updateUrl = safeUpdateUrl(params?.updateUrl);
  const message =
    params?.message?.trim() || (hard ? t('force_update_hard_msg') : t('force_update_soft_msg'));

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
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
        {params?.latestVersionName ? (
          <Text style={styles.meta}>
            {t('force_update_latest', { version: params.latestVersionName })}
          </Text>
        ) : null}
        <Button
          onPress={() => {
            Linking.openURL(updateUrl).catch((err) => logError(err, 'forceUpdate.openUrl'));
          }}
          testID="force-update-download"
        >
          {t('force_update_download')}
        </Button>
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
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
  iconHard: { backgroundColor: '#FEE2E2' },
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
  meta: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
  },
});
