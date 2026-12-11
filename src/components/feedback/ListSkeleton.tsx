/**
 * Skeleton genérico de listado (C17) — filas con pulse.
 */

import React from 'react';
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { t } from '../../i18n';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/spacing';
import { usePulseOpacity } from './pulse';

export const LIST_SKELETON_DEFAULT_ROWS = 6;

type Props = {
  rows?: number;
  /** Anchos relativos de la segunda línea (ciclo). */
  lineWidths?: Array<`${number}%`>;
  testID?: string;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

function SkeletonRow({
  opacity,
  secondWidth,
  boneColor,
}: {
  opacity: Animated.Value;
  secondWidth: `${number}%`;
  boneColor: string;
}) {
  return (
    <View style={styles.row}>
      <Animated.View style={[styles.avatar, { opacity, backgroundColor: boneColor }]} />
      <View style={styles.lines}>
        <Animated.View
          style={[styles.line, styles.linePrimary, { opacity, backgroundColor: boneColor }]}
        />
        <Animated.View
          style={[styles.line, { width: secondWidth, opacity, backgroundColor: boneColor }]}
        />
      </View>
    </View>
  );
}

export function ListSkeleton({
  rows = LIST_SKELETON_DEFAULT_ROWS,
  lineWidths = ['72%', '55%', '64%'],
  testID = 'list-skeleton',
  accessibilityLabel,
  style,
}: Props) {
  const { colors } = useTheme();
  const opacity = usePulseOpacity();
  const count = Math.max(1, rows);
  const items = Array.from({ length: count }, (_, i) => i);

  return (
    <View
      style={[styles.wrap, style]}
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel ?? t('loading_list')}
    >
      {items.map((i) => (
        <SkeletonRow
          key={i}
          opacity={opacity}
          boneColor={colors.border}
          secondWidth={lineWidths[i % lineWidths.length] ?? '60%'}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
  },
  lines: {
    flex: 1,
    gap: 8,
  },
  line: {
    height: 10,
    borderRadius: radius.sm,
  },
  linePrimary: {
    width: '88%',
  },
});
