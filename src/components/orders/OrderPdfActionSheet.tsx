/**
 * Bottom sheet Maytech: Guardar PDF / Compartir / Cancelar (sustituye Alert.alert).
 */

import React, { useMemo } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import type { PrintOrderPdfAction } from '../../lib/orders/shareOrder';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  visible: boolean;
  onSelect: (action: PrintOrderPdfAction) => void;
};

export function OrderPdfActionSheet({ visible, onSelect }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const bottomPad = Math.max(spacing.md, insets.bottom);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => onSelect('cancel')}>
      <View style={styles.backdrop}>
        <Pressable
          style={styles.backdropDismiss}
          onPress={() => onSelect('cancel')}
          accessibilityRole="button"
          accessibilityLabel={t('cancel')}
          testID="order-pdf-sheet-backdrop"
        />
        <View style={[styles.sheet, { paddingBottom: bottomPad }]} testID="order-pdf-action-sheet">
          <View style={styles.handleWrap} accessibilityElementsHidden>
            <View style={styles.handle} />
          </View>
          <Text style={styles.title}>{t('order_share_pdf_title')}</Text>
          <Text style={styles.body}>{t('order_share_pdf_body')}</Text>

          <Pressable
            onPress={() => onSelect('save')}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('order_share_pdf_save')}
            testID="order-pdf-save"
          >
            <Ionicons name="download-outline" size={20} color={colors.primaryForeground} />
            <Text style={styles.primaryBtnText}>{t('order_share_pdf_save')}</Text>
          </Pressable>

          <Pressable
            onPress={() => onSelect('share')}
            style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('order_share_pdf_share')}
            testID="order-pdf-share"
          >
            <Ionicons name="share-outline" size={20} color={colors.foreground} />
            <Text style={styles.secondaryBtnText}>{t('order_share_pdf_share')}</Text>
          </Pressable>

          <Pressable
            onPress={() => onSelect('cancel')}
            style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={t('cancel')}
            testID="order-pdf-cancel"
          >
            <Text style={styles.cancelBtnText}>{t('cancel')}</Text>
          </Pressable>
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
      justifyContent: 'flex-end',
    },
    backdropDismiss: {
      flex: 1,
    },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
      gap: 10,
    },
    handleWrap: {
      alignItems: 'center',
      paddingBottom: spacing.sm,
    },
    handle: {
      width: 36,
      height: 5,
      borderRadius: radius.full,
      backgroundColor: colors.mutedForeground,
      opacity: 0.35,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 17,
      color: colors.foreground,
    },
    body: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
      marginBottom: 4,
    },
    primaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 48,
      borderRadius: radius.md,
      backgroundColor: colors.primary,
      paddingHorizontal: spacing.md,
    },
    primaryBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: colors.primaryForeground,
    },
    secondaryBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 48,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: spacing.md,
    },
    secondaryBtnText: {
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: colors.foreground,
    },
    cancelBtn: {
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
      paddingVertical: 8,
    },
    cancelBtnText: {
      fontFamily: fonts.medium,
      fontSize: 14,
      color: colors.mutedForeground,
    },
    pressed: { opacity: 0.85 },
  });
}
