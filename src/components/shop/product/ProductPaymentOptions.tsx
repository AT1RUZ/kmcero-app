import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CatalogPaymentMethod } from '../../../api/shop';
import { t } from '../../../i18n';
import { type ColorTokens } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { ProductInfoChip } from './ProductInfoChip';

type Props = {
  methods: CatalogPaymentMethod[];
  /** Sin margen superior cuando va en grid con entrega. */
  embedded?: boolean;
  testID?: string;
};

function labelFor(method: CatalogPaymentMethod): string {
  switch (method) {
    case 'efectivo':
      return t('checkout_pay_efectivo');
    case 'zelle':
      return t('checkout_pay_zelle');
    case 'cash':
      return t('checkout_pay_cash');
    case 'transfermovil':
      return t('method_transfermovil');
    case 'laberinto':
      return t('checkout_pay_laberinto');
  }
}

function iconFor(
  method: CatalogPaymentMethod,
):
  | 'wallet-outline'
  | 'card-outline'
  | 'phone-portrait-outline'
  | 'storefront-outline' {
  switch (method) {
    case 'efectivo':
      return 'wallet-outline';
    case 'zelle':
    case 'laberinto':
      return 'card-outline';
    case 'cash':
      return 'storefront-outline';
    case 'transfermovil':
      return 'phone-portrait-outline';
  }
}

/** Solo lectura: métodos de pago del seller presentes en el producto. */
export function ProductPaymentOptions({
  methods,
  embedded,
  testID = 'product-payment-options',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (methods.length === 0) return null;

  return (
    <View style={[styles.wrap, embedded && styles.embedded]} testID={testID}>
      <Text style={styles.title}>{t('product_modal_payment_title')}</Text>
      <View style={styles.row}>
        {methods.map((method) => (
          <ProductInfoChip
            key={method}
            icon={iconFor(method)}
            label={labelFor(method)}
            testID={`${testID}-${method}`}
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
