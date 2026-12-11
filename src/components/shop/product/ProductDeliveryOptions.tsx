import { useTheme } from '../../../theme/ThemeProvider';
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CatalogDeliveryOption } from '../../../api/shop';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { uniqueDeliveryOptions } from './productModalSections';

type Props = {
  options: CatalogDeliveryOption[];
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
  testID = 'product-delivery-options',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unique = uniqueDeliveryOptions(options);
  if (unique.length === 0) return null;

  return (
    <View style={styles.wrap} testID={testID}>
      <Text style={styles.title}>{t('product_modal_delivery_title')}</Text>
      <View style={styles.row}>
        {unique.map((opt) => (
          <View key={opt} style={styles.chip} testID={`${testID}-${opt}`}>
            <Ionicons name={iconFor(opt)} size={16} color={colors.foreground} />
            <Text style={styles.chipText}>{labelFor(opt)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  wrap: {
    marginTop: spacing.md,
  },
  title: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.foreground,
    marginBottom: 8,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.secondary,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.foreground,
  },
});
}
