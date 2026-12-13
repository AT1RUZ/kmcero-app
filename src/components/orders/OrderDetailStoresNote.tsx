/**
 * Card de tienda(s) del pedido — siempre visible (una o varias).
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { BuyerOrder } from '../../api/orders';
import { orderMultiSellerNote } from '../../lib/orders/orderDetailHelpers';
import { orderSellerSummary, uniqueOrderSellerNames } from '../../lib/orders/orderListHelpers';
import { t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  order: Pick<BuyerOrder, 'items' | 'subOrderCount'>;
};

export function OrderDetailStoresNote({ order }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const note = orderMultiSellerNote(order);
  const names = uniqueOrderSellerNames(order.items);
  const summary = orderSellerSummary(order);
  const title =
    names.length > 1 || order.subOrderCount > 1
      ? t('order_receipt_stores')
      : t('order_receipt_store');

  return (
    <View style={styles.card} testID="order-receipt-stores">
      <View style={styles.header}>
        <Ionicons name="storefront-outline" size={18} color={colors.accent} />
        <Text style={styles.title}>{title}</Text>
      </View>
      {note ? <Text style={styles.note}>{note}</Text> : null}
      {names.length > 0 ? (
        <View style={styles.list}>
          {names.map((name) => (
            <Text key={name} style={styles.storeName}>
              • {name}
            </Text>
          ))}
        </View>
      ) : (
        <Text style={styles.storeName}>{summary.name}</Text>
      )}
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
    note: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
    },
    list: { gap: 4 },
    storeName: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
    },
  });
}
