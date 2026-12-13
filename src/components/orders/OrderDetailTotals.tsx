/**
 * Caja de totales: subtotal, envío, total USD (siempre visible).
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BuyerOrder } from '../../api/orders';
import { orderDisplayTotals } from '../../lib/orders/orderDetailHelpers';
import { formatMoney, t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

const MISSING = '—';

type Props = {
  order: Pick<BuyerOrder, 'subtotal' | 'shippingCost' | 'total' | 'items'>;
};

export function OrderDetailTotals({ order }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const totals = useMemo(() => orderDisplayTotals(order), [order]);

  return (
    <View style={styles.card} testID="order-receipt-totals">
      <Text style={styles.sectionLabel}>{t('order_receipt_totals')}</Text>
      <Row
        label={t('order_subtotal')}
        value={totals.subtotal !== null ? formatMoney(totals.subtotal) : MISSING}
        muted={totals.subtotal === null}
      />
      <Row
        label={t('order_shipping_cost')}
        value={totals.shippingCost !== null ? formatMoney(totals.shippingCost) : MISSING}
        muted={totals.shippingCost === null}
      />
      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>{t('order_total')}</Text>
        <Text
          style={[styles.totalValue, totals.total === null && styles.missing]}
        >
          {totals.total !== null ? formatMoney(totals.total) : MISSING}
        </Text>
      </View>
    </View>
  );
}

function Row({
  label,
  value,
  muted,
}: {
  label: string;
  value: string;
  muted?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, muted && styles.missing]}>{value}</Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
      gap: 8,
    },
    sectionLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.mutedForeground,
      letterSpacing: 0.7,
      textTransform: 'uppercase',
      marginBottom: 2,
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
    },
    label: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.mutedForeground,
    },
    value: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
    },
    missing: {
      color: colors.mutedForeground,
      fontFamily: fonts.regular,
    },
    totalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 12,
      marginTop: 4,
      paddingTop: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    totalLabel: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.foreground,
    },
    totalValue: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.accent,
      letterSpacing: -0.3,
    },
  });
}
