/**
 * Badge de estado del comprobante (pedido / pago).
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { OrderStatusTone } from '../../lib/orders/orderDetailHelpers';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';

type Props = {
  text: string;
  tone?: OrderStatusTone;
  /** Fondo sólido success (pago completado). */
  solidSuccess?: boolean;
  testID?: string;
};

export function OrderDetailStatusBadge({
  text,
  tone = 'neutral',
  solidSuccess,
  testID,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const color =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : tone === 'danger'
          ? colors.destructive
          : colors.foreground;

  return (
    <View
      style={[
        styles.badge,
        solidSuccess && tone === 'success' && styles.badgeSolidSuccess,
      ]}
      testID={testID}
    >
      <Text
        style={[
          styles.text,
          { color: solidSuccess && tone === 'success' ? colors.white : color },
        ]}
        numberOfLines={1}
      >
        {text}
      </Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    badge: {
      borderRadius: radius.full,
      paddingHorizontal: 10,
      paddingVertical: 5,
      backgroundColor: colors.secondary,
      alignSelf: 'flex-start',
    },
    badgeSolidSuccess: {
      backgroundColor: colors.success,
    },
    text: {
      fontFamily: fonts.semibold,
      fontSize: 12,
    },
  });
}
