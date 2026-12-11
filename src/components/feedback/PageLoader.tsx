/**
 * Spinner centrado estilo PageLoader web (C17).
 */

import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { t } from '../../i18n';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  label?: string;
  compact?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function PageLoader({
  label,
  compact = false,
  testID = 'page-loader',
  style,
}: Props) {
  const { colors } = useTheme();
  const text = label ?? t(compact ? 'loading_more' : 'loading_page');
  return (
    <View
      style={[compact ? styles.compact : styles.full, style]}
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={text}
    >
      <ActivityIndicator color={colors.primary} size={compact ? 'small' : 'large'} />
      {compact ? null : (
        <Text style={[styles.label, { color: colors.mutedForeground }]}>{text}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  full: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    padding: spacing.xl,
  },
  compact: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.lg,
  },
  label: {
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
  },
});
