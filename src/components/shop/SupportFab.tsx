import React from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import { getTelegramSupportUrl } from '../../lib/support/contactSupport';
import { logError } from '../../telemetry/logger';
import { BOTTOM_PILL_CONTENT_GAP } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/spacing';

/**
 * FAB de ayuda / soporte — misma familia visual que el antiguo CartFab (naranja).
 * Abre el grupo de Telegram de soporte.
 *
 * Flota arriba-derecha del nav. Sin tabs: `style={{ bottom: 24 }}`.
 */
export type SupportFabProps = {
  /** Sobrescribe posición/tamaño; el default ya es absolute bottom-right. */
  style?: StyleProp<ViewStyle>;
};

const FAB_SIZE = 56;

export function SupportFab({ style }: SupportFabProps) {
  const { colors } = useTheme();

  const openTelegram = () => {
    const url = getTelegramSupportUrl();
    void Linking.openURL(url).catch((err) => {
      logError(err, 'supportFab.telegram');
      Alert.alert(t('contacts_title'), t('contacts_open_failed'));
    });
  };

  return (
    <Pressable
      onPress={openTelegram}
      style={({ pressed }) => [
        styles.fab,
        {
          backgroundColor: colors.accent,
          shadowColor: colors.black,
        },
        pressed && styles.fabPressed,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={t('support_fab_a11y')}
      testID="support-fab"
    >
      <Ionicons name="logo-telegram" size={26} color={colors.accentForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: spacing.lg,
    /** Espacio típico sobre BottomPill flotante (64 + inset + gap). */
    bottom: BOTTOM_PILL_CONTENT_GAP,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    zIndex: 20,
  },
  fabPressed: { opacity: 0.88, transform: [{ scale: 0.96 }] },
});
