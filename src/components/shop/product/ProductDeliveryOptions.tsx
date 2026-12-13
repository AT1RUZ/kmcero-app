import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CatalogDeliveryOption } from '../../../api/shop';
import { t } from '../../../i18n';
import { type ColorTokens } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { uniqueDeliveryOptions } from './productModalSections';
import { ProductInfoChip } from './ProductInfoChip';

type Props = {
  options: CatalogDeliveryOption[];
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
  embedded,
  testID = 'product-delivery-options',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unique = uniqueDeliveryOptions(options);
  if (unique.length === 0) return null;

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
  });
}
