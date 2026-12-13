/**
 * Bloque de pago: método + badge de estado.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BuyerOrder } from '../../api/orders';
import { isOrderPaid, isTransfermovilMethod } from '../../api/orders';
import { OrderDetailStatusBadge } from './OrderDetailStatusBadge';
import {
  orderPaymentMethodLabel,
  paymentStatusTone,
} from '../../lib/orders/orderDetailHelpers';
import { formatDateTime, paymentStatusLabel, t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  order: BuyerOrder;
  canResume?: boolean;
};

export function OrderDetailPaymentSection({ order, canResume }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const method = orderPaymentMethodLabel(order.paymentMethod);
  const paid = isOrderPaid(order);
  const tone = paymentStatusTone(order.paymentStatus, { paid, canResume });

  if (!method && !order.paymentStatus) return null;

  const icon: React.ComponentProps<typeof Ionicons>['name'] = isTransfermovilMethod(
    order.paymentMethod,
  )
    ? 'phone-portrait-outline'
    : 'card-outline';

  return (
    <View style={styles.card} testID="order-receipt-payment">
      <Text style={styles.sectionLabel}>{t('order_receipt_payment')}</Text>
      <View style={styles.row}>
        {method ? (
          <View style={styles.methodChip}>
            <Ionicons name={icon} size={14} color={colors.accent} />
            <Text style={styles.methodText}>{method}</Text>
          </View>
        ) : null}
        <OrderDetailStatusBadge
          text={paymentStatusLabel(order.paymentStatus)}
          tone={tone}
          solidSuccess={paid && !canResume}
          testID="order-receipt-pay-status"
        />
      </View>
      {order.paidAt ? (
        <Text style={styles.meta}>
          {t('order_paid_at')}: {formatDateTime(order.paidAt)}
        </Text>
      ) : null}
      {canResume && order.expiresAt ? (
        <Text style={styles.warn}>{t('order_expires', { date: formatDateTime(order.expiresAt) })}</Text>
      ) : null}
      {order.tmAwaitingStockReservation ? (
        <Text style={styles.warn}>{t('order_tm_awaiting_stock')}</Text>
      ) : null}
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
      gap: 10,
    },
    sectionLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.mutedForeground,
      letterSpacing: 0.7,
      textTransform: 'uppercase',
    },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    methodChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      borderRadius: radius.full,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderWidth: 1,
      borderColor: colors.accent,
    },
    methodText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.accent,
    },
    meta: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    warn: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.warning,
      lineHeight: 17,
    },
  });
}
