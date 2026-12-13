import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CatalogDeliveryOption, CatalogPaymentMethod } from '../../../api/shop';
import { t } from '../../../i18n';
import { type ColorTokens } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { ProductDeliveryOptions } from './ProductDeliveryOptions';
import { ProductPaymentOptions } from './ProductPaymentOptions';
import { ProductPickupAvailability } from './ProductPickupAvailability';
import { uniqueDeliveryOptions } from './productModalSections';

type Props = {
  productId: string;
  deliveryOptions: CatalogDeliveryOption[];
  paymentMethods: CatalogPaymentMethod[];
  shippingPrice?: number | null;
  freeShipping?: boolean;
  sellerName?: string;
  showDelivery: boolean;
  showPayment: boolean;
  /** Modal de producto visible (cierra sheet de sedes al ocultarse). */
  active?: boolean;
};

/**
 * Bloque entrega + pago (dos columnas en ancho) + nota de checkout + fila de recogida.
 * El modal pasa `displayDeliveryOptions` (fallback PICKUP+DELIVERY si el catálogo viene vacío).
 */
export function ProductFulfillmentSection({
  productId,
  deliveryOptions,
  paymentMethods,
  shippingPrice,
  freeShipping,
  sellerName,
  showDelivery,
  showPayment,
  active = true,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const unique = uniqueDeliveryOptions(deliveryOptions);
  const hasPickup = unique.includes('PICKUP');
  const showGrid = showDelivery || showPayment;

  if (!showGrid && !hasPickup) return null;

  return (
    <View style={styles.wrap} testID="product-fulfillment-section">
      {showGrid ? (
        <>
          <View style={styles.grid}>
            {showDelivery ? (
              <ProductDeliveryOptions
                options={deliveryOptions}
                shippingPrice={shippingPrice}
                freeShipping={freeShipping}
                embedded
              />
            ) : null}
            {showPayment ? (
              <ProductPaymentOptions methods={paymentMethods} embedded />
            ) : null}
          </View>
          <Text style={styles.note}>{t('product_modal_fulfillment_note')}</Text>
        </>
      ) : null}

      {hasPickup ? (
        <ProductPickupAvailability
          productId={productId}
          sellerName={sellerName}
          active={active}
        />
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      marginTop: spacing.md,
    },
    grid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.md,
    },
    note: {
      marginTop: spacing.sm,
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.mutedForeground,
      fontStyle: 'italic',
    },
  });
}
