import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';
import { ProductInfoChip } from './ProductInfoChip';
import { ProductPickupBranchesSheet } from './ProductPickupBranchesSheet';

type Props = {
  productId: string;
  sellerName?: string;
  /** Si el modal padre se cierra, también cerramos el sheet anidado. */
  active?: boolean;
  testID?: string;
};

/** Fila informativa de recogida + acceso a sedes/horarios. */
export function ProductPickupAvailability({
  productId,
  sellerName,
  active = true,
  testID = 'product-pickup-availability',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    if (!active) setSheetOpen(false);
  }, [active, productId]);

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.row}>
        <View style={styles.left}>
          <ProductInfoChip
            icon="location-outline"
            label={t('product_modal_pickup_available')}
            testID={`${testID}-chip`}
          />
          <Text style={styles.helper}>{t('product_modal_pickup_helper')}</Text>
        </View>
        <Pressable
          style={styles.outlineBtn}
          onPress={() => setSheetOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={t('product_modal_pickup_view_branches')}
          testID={`${testID}-open`}
        >
          <Ionicons name="calendar-outline" size={16} color={colors.foreground} />
          <Text style={styles.outlineBtnText}>{t('product_modal_pickup_view_branches')}</Text>
        </Pressable>
      </View>

      <ProductPickupBranchesSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        productId={productId}
        sellerName={sellerName}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      marginTop: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: 12,
      flexWrap: 'wrap',
    },
    left: {
      flex: 1,
      minWidth: 160,
      gap: 6,
    },
    helper: {
      fontFamily: fonts.regular,
      fontSize: 12,
      lineHeight: 16,
      color: colors.mutedForeground,
      fontStyle: 'italic',
    },
    outlineBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    outlineBtnText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
    },
  });
}
