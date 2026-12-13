/**
 * Fila botón+icono del hub «Más» (C4).
 * Título + descripción corta (texto secundario muted).
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CuentaHubIcon } from '../../navigation/cuentaHub';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  icon: CuentaHubIcon;
  label: string;
  /** Una línea bajo el título; qué permite la opción. */
  description: string;
  onPress: () => void;
  testID: string;
};

export function MoreHubRow({ icon, label, description, onPress, testID }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
        pressed && styles.rowPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={description}
      testID={testID}
    >
      <View style={[styles.iconWrap, { backgroundColor: colors.muted }]}>
        <Ionicons name={icon} size={22} color={colors.accent} />
      </View>
      <View style={styles.textCol}>
        <Text style={[styles.label, { color: colors.foreground }]} numberOfLines={1}>
          {label}
        </Text>
        <Text
          style={[styles.description, { color: colors.mutedForeground }]}
          numberOfLines={2}
        >
          {description}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    minHeight: 56,
  },
  rowPressed: { opacity: 0.85 },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    flex: 1,
    gap: 2,
    minWidth: 0,
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 15,
  },
  description: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
  },
});
