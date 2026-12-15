/**
 * Diálogo de confirmación Maytech (card centrada): título, mensaje, primario + secundario.
 * También usable de forma declarativa (`visible` + handlers).
 */

import React, { useMemo } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';

export type AppConfirmDialogProps = {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  /** `null` oculta el secundario (CTA única). */
  cancelLabel?: string | null;
  destructive?: boolean;
  /** Icono Ionicons opcional junto al título. */
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  onConfirm: () => void;
  onCancel: () => void;
  testID?: string;
};

export function AppConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive = false,
  icon,
  onConfirm,
  onCancel,
  testID = 'app-confirm-dialog',
}: AppConfirmDialogProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const showCancel = cancelLabel !== null;
  const secondaryLabel = cancelLabel === undefined ? t('cancel') : cancelLabel;
  const iconColor = destructive ? colors.destructive : colors.foreground;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <Pressable
          style={styles.backdropDismiss}
          onPress={onCancel}
          accessibilityRole="button"
          accessibilityLabel={secondaryLabel || t('common_close')}
          testID={`${testID}-backdrop`}
        />
        <View style={styles.card} testID={testID} accessibilityRole="alert">
          <View style={styles.titleRow}>
            {icon ? (
              <Ionicons
                name={icon}
                size={22}
                color={iconColor}
                accessibilityElementsHidden
                importantForAccessibility="no"
                testID={`${testID}-icon`}
              />
            ) : null}
            <Text style={[styles.title, icon ? styles.titleWithIcon : null]}>{title}</Text>
          </View>
          {message.trim() ? <Text style={styles.body}>{message}</Text> : null}
          <View style={styles.actions}>
            {showCancel && secondaryLabel ? (
              <Button
                variant="outline"
                onPress={onCancel}
                style={styles.btn}
                testID={`${testID}-cancel`}
                accessibilityLabel={secondaryLabel}
              >
                {secondaryLabel}
              </Button>
            ) : null}
            <Button
              variant={destructive ? 'destructive' : 'default'}
              onPress={onConfirm}
              style={styles.btn}
              testID={`${testID}-confirm`}
              accessibilityLabel={confirmLabel}
            >
              {confirmLabel}
            </Button>
          </View>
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
      justifyContent: 'center',
      padding: spacing.lg,
    },
    backdropDismiss: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing.md,
      gap: spacing.sm,
      borderWidth: 1,
      borderColor: colors.border,
      zIndex: 1,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 17,
      color: colors.foreground,
    },
    titleWithIcon: {
      flex: 1,
    },
    body: {
      fontFamily: fonts.regular,
      fontSize: 14,
      lineHeight: 20,
      color: colors.mutedForeground,
      marginBottom: spacing.sm,
    },
    actions: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.xs,
    },
    btn: {
      flex: 1,
    },
  });
}
