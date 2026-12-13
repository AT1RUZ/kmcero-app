import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { StockAvailabilityTier } from '../../../api/types';
import { stockLabelFromServer } from '../../../api/shop';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';

type Props = {
  sellerName?: string;
  stockAvailabilityTier: StockAvailabilityTier | null;
  isInStock: boolean;
  testID?: string;
};

function availabilityIconBg(statusColor: string): string {
  return `${statusColor}22`;
}

/**
 * Dos cards lado a lado (referencia web): VENDEDOR + DISPONIBILIDAD.
 * Sustituye los chips de stock/vendedor en el modal de producto.
 */
export function ProductSellerAvailabilityCards({
  sellerName,
  stockAvailabilityTier,
  isInStock,
  testID = 'product-seller-availability',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const stock = stockLabelFromServer(stockAvailabilityTier, isInStock);
  const name = sellerName?.trim() || t('product_modal_seller_label');

  return (
    <View style={styles.row} testID={testID}>
      <View style={styles.card} testID={`${testID}-seller`}>
        <View style={[styles.iconCircle, styles.sellerIconBg]}>
          <Ionicons name="person-outline" size={20} color={colors.mutedForeground} />
        </View>
        <View style={styles.textCol}>
          <Text style={styles.label}>{t('product_modal_seller_card_label')}</Text>
          <Text style={styles.value} numberOfLines={2}>
            {name}
          </Text>
        </View>
      </View>

      <View style={styles.card} testID={`${testID}-stock`}>
        <View
          style={[styles.iconCircle, { backgroundColor: availabilityIconBg(stock.color) }]}
        >
          <Ionicons name="storefront-outline" size={20} color={stock.color} />
        </View>
        <View style={styles.textCol}>
          <Text style={styles.label}>{t('product_modal_availability_label')}</Text>
          <Text style={[styles.value, { color: stock.color }]} numberOfLines={1}>
            {stock.text}
          </Text>
          <Text style={styles.helper} numberOfLines={3}>
            {t('product_modal_availability_helper')}
          </Text>
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    row: {
      flexDirection: 'row',
      gap: spacing.sm,
      marginTop: spacing.sm,
      marginBottom: spacing.sm,
    },
    card: {
      flex: 1,
      minWidth: 0,
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      paddingVertical: 12,
      paddingHorizontal: 10,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    iconCircle: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    sellerIconBg: {
      backgroundColor: colors.secondary,
    },
    textCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    label: {
      fontFamily: fonts.semibold,
      fontSize: 10,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      color: colors.mutedForeground,
    },
    value: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.foreground,
      lineHeight: 18,
    },
    helper: {
      fontFamily: fonts.regular,
      fontSize: 10,
      lineHeight: 13,
      color: colors.mutedForeground,
      marginTop: 2,
    },
  });
}
