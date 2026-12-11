/**
 * Skeleton grid del catálogo (C15) — pulse mientras carga / página siguiente.
 */

import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { usePulseOpacity } from '../feedback/pulse';
import { t } from '../../i18n';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/spacing';

/** Filas × 2 columnas; 8 placeholders ≈ primera página (C15). */
export const CATALOG_SKELETON_COUNT = 8;

type Props = {
  /** Número de tarjetas placeholder (par preferible para 2 columnas). */
  count?: number;
  testID?: string;
};

function SkeletonCard({
  opacity,
  boneColor,
}: {
  opacity: Animated.Value;
  boneColor: string;
}) {
  return (
    <View style={styles.card}>
      <Animated.View style={[styles.image, { opacity, backgroundColor: boneColor }]} />
      <Animated.View
        style={[styles.line, styles.lineWide, { opacity, backgroundColor: boneColor }]}
      />
      <Animated.View
        style={[styles.line, styles.lineMid, { opacity, backgroundColor: boneColor }]}
      />
      <Animated.View
        style={[styles.line, styles.lineShort, { opacity, backgroundColor: boneColor }]}
      />
    </View>
  );
}

export function CatalogProductSkeleton({
  count = CATALOG_SKELETON_COUNT,
  testID = 'shop-catalog-skeleton',
}: Props) {
  const { colors } = useTheme();
  const opacity = usePulseOpacity(0.4, 1, 700);
  const cards = Array.from({ length: Math.max(1, count) }, (_, i) => i);

  return (
    <View
      style={styles.grid}
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={t('shop_skeleton_loading')}
    >
      {cards.map((i) => (
        <View key={i} style={styles.cell}>
          <SkeletonCard opacity={opacity} boneColor={colors.border} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    paddingHorizontal: 4,
    paddingVertical: spacing.sm,
  },
  cell: {
    width: '47%',
    flexGrow: 1,
  },
  card: {
    gap: 8,
    marginBottom: 8,
  },
  image: {
    aspectRatio: 1,
    borderRadius: radius.lg,
  },
  line: {
    height: 10,
    borderRadius: radius.sm,
    alignSelf: 'center',
  },
  lineWide: { width: '88%' },
  lineMid: { width: '55%' },
  lineShort: { width: '40%' },
});
