import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CatalogDeliveryOption } from '../../../api/shop';
import { t } from '../../../i18n';
import { formatShippingCostLabel } from '../../../lib/checkout/shippingDisplay';
import { type ColorTokens } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { uniqueDeliveryOptions } from './productModalSections';
import { ProductInfoChip } from './ProductInfoChip';

type Props = {
  options: CatalogDeliveryOption[];
  /** Coste de envío del catálogo (`shippingPrice` / gratis). */
  shippingPrice?: number | null;
  freeShipping?: boolean;
  /** Sin margen superior cuando va en grid con pagos. */
  embedded?: boolean;
  testID?: string;
};

function labelFor(option: CatalogDeliveryOption): string {
  return option === 'PICKUP'
    ? t('product_modal_delivery_pickup')
    : t('product_modal_delivery_shipping');
}

function iconFor(option: CatalogDeliveryOption): 'storefront-outline' | 'bicycle-outline' {
  return option === 'PICKUP' ? 'storefront-outline' : 'bicycle-outline';
}

/** Solo lectura: muestra opciones presentes en el producto (checkout elige método). */
export function ProductDeliveryOptions({
  options,
  shippingPrice,
  freeShipping,
  embedded,
  testID = 'product-delivery-options',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unique = uniqueDeliveryOptions(options);
  if (unique.length === 0) return null;

  const hasDelivery = unique.includes('DELIVERY');
  const costLabel = hasDelivery
    ? formatShippingCostLabel({ shippingPrice, freeShipping })
    : null;
  const shippingHint = hasDelivery
    ? costLabel
      ? t('product_modal_shipping_cost_line', { cost: costLabel })
      : t('product_modal_shipping_available')
    : null;

  return (
    <View style={[styles.wrap, embedded && styles.embedded]} testID={testID}>
      <Text style={styles.title}>{t('product_modal_delivery_title')}</Text>
      <View style={styles.row}>
        {unique.map((opt) => (
          <ProductInfoChip
            key={opt}
            icon={iconFor(opt)}
            label={labelFor(opt)}
            testID={`${testID}-${opt}`}
          />
        ))}
      </View>
      {shippingHint ? (
        <Text style={styles.shippingHint} testID={`${testID}-shipping-cost`}>
          {shippingHint}
        </Text>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      marginTop: spacing.md,
      flex: 1,
      minWidth: 140,
    },
    embedded: {
      marginTop: 0,
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: colors.mutedForeground,
      marginBottom: 8,
    },
    row: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    shippingHint: {
      marginTop: 8,
      fontFamily: fonts.medium,
      fontSize: 12,
      lineHeight: 16,
      color: colors.foreground,
    },
  });
}
