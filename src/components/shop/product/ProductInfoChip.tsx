import React, { useMemo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { type ColorTokens, radius } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';

type Props = {
  label: string;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  /** Contorno suave (p. ej. chip "Principal"). */
  outlined?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

/** Chip informativo gris claro (referencia producto: entrega / pago / sedes). */
export function ProductInfoChip({ label, icon, outlined, testID, style }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View
      style={[styles.chip, outlined ? styles.outlined : styles.filled, style]}
      testID={testID}
    >
      {icon ? <Ionicons name={icon} size={14} color={colors.foreground} /> : null}
      <Text style={styles.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 6,
      paddingHorizontal: 10,
      borderRadius: radius.md,
      maxWidth: '100%',
    },
    filled: {
      backgroundColor: colors.secondary,
      borderWidth: 0,
    },
    outlined: {
      backgroundColor: 'transparent',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    text: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.foreground,
      flexShrink: 1,
    },
  });
}
