/**
 * Envío y seguimiento: filas por sub-pedido / pedido, tracking real si existe,
 * o estado (como en el comprobante web) cuando no hay número de guía.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BuyerOrder } from '../../api/orders';
import {
  orderUniqueDeliveryLabels,
} from '../../lib/orders/orderDetailHelpers';
import { orderStatusLabel, t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  order: BuyerOrder;
};

export function OrderDetailShippingTracking({ order }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const deliveryLabels = orderUniqueDeliveryLabels(order.items);
  const rows =
    order.fulfillments.length > 0
      ? order.fulfillments
      : [
          {
            id: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            trackingNumber: order.trackingNumber,
            carrier: order.carrier,
          },
        ];

  return (
    <View style={styles.card} testID="order-receipt-shipping-tracking">
      <View style={styles.header}>
        <Ionicons name="bicycle-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>{t('order_receipt_shipping_tracking')}</Text>
      </View>

      {order.subOrderCount > 1 ? (
        <Text style={styles.meta}>
          {t('order_receipt_suborders_count', { count: order.subOrderCount })}
        </Text>
      ) : null}

      {deliveryLabels.length > 0 ? (
        <Text style={styles.meta}>
          {t('order_receipt_delivery_methods', {
            methods: deliveryLabels.join(' · '),
          })}
        </Text>
      ) : null}

      <View style={styles.list}>
        {rows.map((row) => {
          const numberLabel = row.orderNumber?.trim() || order.orderNumber;
          const statusText = orderStatusLabel(row.status ?? order.status);
          const tracking = row.trackingNumber?.trim() || null;
          const carrier = row.carrier?.trim() || null;
          return (
            <View key={row.id} style={styles.row} testID={`order-tracking-row-${row.id}`}>
              <View style={styles.rowTop}>
                <Text style={styles.orderNum} numberOfLines={1}>
                  #{numberLabel}
                </Text>
                <View style={styles.statusPill}>
                  <Text style={styles.statusText} numberOfLines={1}>
                    {statusText}
                  </Text>
                </View>
              </View>
              {tracking ? (
                <View style={styles.trackingBlock}>
                  <Text style={styles.trackingLabel}>{t('order_receipt_tracking_number')}</Text>
                  <Text style={styles.trackingValue} selectable>
                    {tracking}
                  </Text>
                  {carrier ? (
                    <Text style={styles.carrier}>
                      {t('order_receipt_carrier', { carrier })}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={styles.noTracking}>{t('order_receipt_tracking_pending')}</Text>
              )}
            </View>
          );
        })}
      </View>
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
    },
    meta: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      lineHeight: 17,
    },
    list: { gap: 10 },
    row: {
      gap: 6,
      paddingTop: 8,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    rowTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    orderNum: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: colors.foreground,
      flexShrink: 1,
    },
    statusPill: {
      backgroundColor: colors.secondary,
      borderRadius: radius.full,
      paddingHorizontal: 8,
      paddingVertical: 3,
      maxWidth: '55%',
    },
    statusText: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      color: colors.foreground,
    },
    trackingBlock: { gap: 2 },
    trackingLabel: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.mutedForeground,
    },
    trackingValue: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
    },
    carrier: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    noTracking: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      lineHeight: 17,
    },
  });
}
