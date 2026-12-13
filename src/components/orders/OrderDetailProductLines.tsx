/**
 * Productos y entrega: cards móviles (imagen, título, entrega, tienda, qty × precio).
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BuyerOrderItem } from '../../api/orders';
import { resolveMediaUrl } from '../../api/shop';
import { MediaImage } from '../ui/MediaImage';
import {
  isPickupDeliveryMethod,
  orderItemDeliveryChipLabel,
  orderLineTotal,
} from '../../lib/orders/orderDetailHelpers';
import { formatMoney, t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  items: BuyerOrderItem[];
};

export function OrderDetailProductLines({ items }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  if (items.length === 0) return null;

  return (
    <View style={styles.section} testID="order-receipt-products">
      <Text style={styles.sectionTitle}>
        {t('order_receipt_products')} ({items.length})
      </Text>
      {items.map((item) => (
        <ProductLineCard key={item.id} item={item} />
      ))}
    </View>
  );
}

function ProductLineCard({ item }: { item: BuyerOrderItem }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const deliveryLabel = orderItemDeliveryChipLabel(item.deliveryMethod);
  const pickup = isPickupDeliveryMethod(item.deliveryMethod);
  const lineTotal = orderLineTotal(item);
  const unit = item.unitPrice !== null ? formatMoney(item.unitPrice) : null;
  const productRef = item.productId?.trim() || null;

  return (
    <View style={styles.card} testID={`order-receipt-item-${item.id}`}>
      <MediaImage
        uri={resolveMediaUrl(item.image)}
        placeholder={require('../../../assets/brand/placeholder2.webp')}
        thumbnail
        style={styles.thumb}
      />
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title}
        </Text>
        {productRef ? (
          <Text style={styles.sku} numberOfLines={1}>
            {t('order_receipt_product_ref', { id: productRef.slice(0, 12) })}
          </Text>
        ) : null}

        <View style={styles.chipRow}>
          {deliveryLabel ? (
            <View style={[styles.deliveryChip, pickup ? styles.pickupChip : styles.shipChip]}>
              <Text
                style={[
                  styles.deliveryText,
                  { color: pickup ? colors.emerald : colors.accent },
                ]}
              >
                {deliveryLabel}
              </Text>
            </View>
          ) : null}
          {item.sellerName ? (
            <Text style={styles.store} numberOfLines={1}>
              {item.sellerName}
            </Text>
          ) : null}
        </View>

        <View style={styles.priceRow}>
          <Text style={styles.qty}>
            {unit
              ? t('order_item_line', { qty: item.quantity, price: unit })
              : t('orders_card_item_qty', { qty: item.quantity })}
          </Text>
          {lineTotal !== null ? (
            <Text style={styles.lineTotal}>{formatMoney(lineTotal)}</Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    section: { gap: spacing.sm },
    sectionTitle: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
      letterSpacing: 0.1,
    },
    card: {
      flexDirection: 'row',
      gap: 12,
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
      alignItems: 'flex-start',
    },
    thumb: {
      width: 64,
      height: 64,
      borderRadius: radius.md,
      backgroundColor: colors.secondary,
    },
    body: { flex: 1, gap: 4, minWidth: 0 },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
      lineHeight: 19,
    },
    sku: {
      fontFamily: fonts.regular,
      fontSize: 11,
      color: colors.mutedForeground,
    },
    chipRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
      marginTop: 2,
    },
    deliveryChip: {
      borderRadius: radius.full,
      paddingHorizontal: 8,
      paddingVertical: 3,
      backgroundColor: colors.muted,
    },
    pickupChip: {
      backgroundColor: colors.secondary,
    },
    shipChip: {
      backgroundColor: colors.secondary,
    },
    deliveryText: {
      fontFamily: fonts.semibold,
      fontSize: 11,
    },
    store: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      flexShrink: 1,
    },
    priceRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: 8,
      marginTop: 4,
    },
    qty: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      flexShrink: 1,
    },
    lineTotal: {
      fontFamily: fonts.bold,
      fontSize: 14,
      color: colors.foreground,
    },
  });
}
