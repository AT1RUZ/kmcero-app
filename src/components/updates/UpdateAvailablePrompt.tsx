/**
 * Cartel de "nueva versión" al entrar a la app.
 * No actualiza aquí: lleva a Más → Actualizaciones, donde el usuario
 * aplica primero la OTA y luego, si hay APK, la descarga con progreso.
 */

import React, { useMemo } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../ui/Button';
import { t } from '../../i18n';
import { formatVersionLabel } from '../../lib/updates/otaUpdates';
import { radius, type ColorTokens } from '../../theme/colors';
import { spacing } from '../../theme/spacing';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';

type Props = {
  visible: boolean;
  versionName?: string | null;
  versionCode?: number | null;
  onUpdate: () => void;
  onDismiss: () => void;
};

export function UpdateAvailablePrompt({
  visible,
  versionName,
  versionCode,
  onUpdate,
  onDismiss,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const target = formatVersionLabel({ name: versionName ?? undefined, code: versionCode ?? undefined });

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card} testID="update-available-prompt">
          <View style={styles.iconWrap}>
            <Ionicons name="cloud-download-outline" size={32} color={colors.primary} />
          </View>
          <Text style={styles.title}>{t('update_prompt_title')}</Text>
          <Text style={styles.body}>{t('update_prompt_body')}</Text>
          <Text style={styles.version}>{target}</Text>
          <Button size="lg" onPress={onUpdate} testID="update-prompt-go">
            {t('update_prompt_action')}
          </Button>
          <Button variant="ghost" onPress={onDismiss} testID="update-prompt-later">
            {t('update_prompt_later')}
          </Button>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.lg,
    },
    card: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing['2xl'],
      gap: 10,
      alignItems: 'center',
    },
    iconWrap: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.foreground,
      textAlign: 'center',
    },
    body: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: colors.mutedForeground,
      textAlign: 'center',
    },
    version: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
      marginBottom: spacing.xs,
    },
  });
}
