/**
 * Meta chips: fecha pedido | última actualización | estado.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BuyerOrder } from '../../api/orders';
import { OrderDetailStatusBadge } from './OrderDetailStatusBadge';
import {
  orderLastActivityAt,
  orderStatusTone,
} from '../../lib/orders/orderDetailHelpers';
import { formatDateTime, orderStatusLabel, t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  order: BuyerOrder;
};

export function OrderDetailMetaChips({ order }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const lastActivity = orderLastActivityAt(order);
  const showUpdated =
    Boolean(lastActivity) &&
    lastActivity !== order.createdAt &&
    (Boolean(order.paidAt) || Boolean(order.cancelledAt));

  return (
    <View style={styles.row} testID="order-receipt-meta">
      {order.createdAt ? (
        <MetaCard
          label={t('order_receipt_ordered_at')}
          value={formatDateTime(order.createdAt)}
        />
      ) : null}
      {showUpdated && lastActivity ? (
        <MetaCard
          label={t('order_receipt_updated_at')}
          value={formatDateTime(lastActivity)}
        />
      ) : null}
      <View style={styles.card}>
        <Text style={styles.label}>{t('order_status')}</Text>
        <OrderDetailStatusBadge
          text={orderStatusLabel(order.status)}
          tone={orderStatusTone(order.status)}
          testID="order-receipt-status"
        />
      </View>
    </View>
  );
}

function MetaCard({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.card}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    card: {
      flexGrow: 1,
      flexBasis: '45%',
      minWidth: 140,
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
      gap: 6,
    },
    label: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.mutedForeground,
      letterSpacing: 0.6,
      textTransform: 'uppercase',
    },
    value: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: colors.foreground,
      lineHeight: 18,
    },
  });
}
