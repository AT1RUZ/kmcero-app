/**
 * Skeleton alineado con OrderListCard (misma card: padding, radio, secciones).
 */

import React, { useMemo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { usePulseOpacity } from '../feedback/pulse';
import { ORDERS_FIRST_PAGE_SIZE } from '../../query/ordersPaging';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/spacing';

type Props = {
  count?: number;
  testID?: string;
  accessibilityLabel?: string;
};

function Bone({
  opacity,
  color,
  style,
}: {
  opacity: Animated.Value;
  color: string;
  style?: object;
}) {
  return (
    <Animated.View style={[{ backgroundColor: color, opacity }, style]} />
  );
}

function OrderListCardSkeletonItem({
  opacity,
  boneColor,
  styles,
}: {
  opacity: Animated.Value;
  boneColor: string;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Bone opacity={opacity} color={boneColor} style={styles.titleBone} />
        <Bone opacity={opacity} color={boneColor} style={styles.badgeBone} />
      </View>
      <Bone opacity={opacity} color={boneColor} style={styles.timestampBone} />

      <View style={styles.storeTotalRow}>
        <View style={styles.storeCol}>
          <Bone opacity={opacity} color={boneColor} style={styles.labelBone} />
          <View style={styles.storeIdentity}>
            <Bone opacity={opacity} color={boneColor} style={styles.avatarBone} />
            <Bone opacity={opacity} color={boneColor} style={styles.storeNameBone} />
          </View>
        </View>
        <View style={styles.totalCol}>
          <Bone opacity={opacity} color={boneColor} style={styles.labelBone} />
          <Bone opacity={opacity} color={boneColor} style={styles.totalBone} />
        </View>
      </View>

      <View style={styles.hairline} />

      <View style={styles.block}>
        <Bone opacity={opacity} color={boneColor} style={styles.labelBone} />
        <View style={styles.badgeRow}>
          <Bone opacity={opacity} color={boneColor} style={styles.payBadgeBone} />
          <Bone opacity={opacity} color={boneColor} style={styles.methodBadgeBone} />
        </View>
      </View>

      <View style={styles.block}>
        <Bone opacity={opacity} color={boneColor} style={styles.labelBone} />
        <Bone opacity={opacity} color={boneColor} style={styles.itemBone} />
        <Bone opacity={opacity} color={boneColor} style={[styles.itemBone, styles.itemBoneShort]} />
      </View>

      <Bone opacity={opacity} color={boneColor} style={styles.ctaBone} />
    </View>
  );
}

export function OrderListCardSkeleton({
  count = ORDERS_FIRST_PAGE_SIZE,
  testID = 'orders-loading',
  accessibilityLabel,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const opacity = usePulseOpacity();
  const n = Math.max(1, count);
  const items = Array.from({ length: n }, (_, i) => i);

  return (
    <View
      style={styles.wrap}
      testID={testID}
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
    >
      {items.map((i) => (
        <OrderListCardSkeletonItem
          key={i}
          opacity={opacity}
          boneColor={colors.border}
          styles={styles}
        />
      ))}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.md,
      marginBottom: spacing.md,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    titleBone: {
      height: 18,
      width: '52%',
      borderRadius: radius.sm,
    },
    badgeBone: {
      height: 24,
      width: 72,
      borderRadius: radius.full,
    },
    timestampBone: {
      height: 12,
      width: '38%',
      borderRadius: radius.sm,
      marginTop: -spacing.xs,
    },
    storeTotalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    storeCol: { flex: 1, gap: 6, minWidth: 0 },
    totalCol: { alignItems: 'flex-end', gap: 4 },
    labelBone: {
      height: 10,
      width: 56,
      borderRadius: radius.sm,
    },
    storeIdentity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    avatarBone: {
      width: 28,
      height: 28,
      borderRadius: 14,
    },
    storeNameBone: {
      height: 14,
      width: '55%',
      borderRadius: radius.sm,
      flexGrow: 1,
      maxWidth: 140,
    },
    totalBone: {
      height: 22,
      width: 72,
      borderRadius: radius.sm,
    },
    hairline: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      alignSelf: 'stretch',
    },
    block: { gap: 8 },
    badgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    payBadgeBone: {
      height: 26,
      width: 88,
      borderRadius: radius.full,
    },
    methodBadgeBone: {
      height: 26,
      width: 96,
      borderRadius: radius.full,
    },
    itemBone: {
      height: 14,
      width: '88%',
      borderRadius: radius.sm,
    },
    itemBoneShort: {
      width: '64%',
    },
    ctaBone: {
      height: 48,
      alignSelf: 'stretch',
      borderRadius: radius.lg,
      marginTop: 2,
    },
  });
}
