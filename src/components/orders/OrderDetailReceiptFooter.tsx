/**
 * Pie del comprobante: agradecimiento + conservar recibo.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n';
import { type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  orderNumber: string;
};

export function OrderDetailReceiptFooter({ orderNumber }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  return (
    <View style={styles.wrap} testID="order-receipt-footer">
      <Text style={styles.thanks}>{t('order_receipt_thanks')}</Text>
      <Text style={styles.keep}>
        {t('order_receipt_keep', { order: orderNumber })}
      </Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      alignItems: 'center',
      gap: 6,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.sm,
    },
    thanks: {
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: colors.foreground,
      textAlign: 'center',
    },
    keep: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      textAlign: 'center',
      lineHeight: 18,
    },
  });
}
