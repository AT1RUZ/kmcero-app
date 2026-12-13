/**
 * Hero del comprobante: superficie oscura Maytech + acento naranja.
 */

import React, { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { shortInternalOrderId } from '../../lib/orders/orderDetailHelpers';
import { t } from '../../i18n';
import { MaytechOrange, radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

const HERO_BG = '#121212';
const HERO_MUTED = '#B0B0B0';

type Props = {
  orderNumber: string;
  orderId: string;
};

export function OrderDetailHero({ orderNumber, orderId }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const internalId = shortInternalOrderId(orderId);

  return (
    <View style={styles.hero} testID="order-receipt-hero">
      <View style={styles.accentBar} />
      <View style={styles.brandRow}>
        <Image
          source={require('../../../assets/brand/km-cero-logo.png')}
          style={styles.logo}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.marketplace}>{t('order_receipt_marketplace')}</Text>
          <Text style={styles.brandMark}>{t('order_receipt_brand')}</Text>
        </View>
      </View>

      <Text style={styles.title}>{t('order_share_receipt_title')}</Text>
      <Text style={styles.subtitle}>{t('order_receipt_subtitle')}</Text>

      <Text style={styles.orderNumber} selectable testID="order-receipt-number">
        {orderNumber}
      </Text>
      <Text style={styles.internalId} selectable>
        {t('order_receipt_internal_id', { id: internalId })}
      </Text>
    </View>
  );
}

function createStyles(_colors: ColorTokens) {
  return StyleSheet.create({
    hero: {
      backgroundColor: HERO_BG,
      borderRadius: radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: '#2A2A2A',
      padding: spacing.lg,
      gap: spacing.sm,
      overflow: 'hidden',
      position: 'relative',
    },
    accentBar: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      width: 4,
      backgroundColor: MaytechOrange,
    },
    brandRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      marginBottom: 4,
      paddingLeft: 4,
    },
    logo: {
      width: 40,
      height: 40,
      borderRadius: radius.md,
    },
    marketplace: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: HERO_MUTED,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
    brandMark: {
      fontFamily: fonts.brand,
      fontSize: 20,
      color: '#FFFFFF',
      letterSpacing: -0.3,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: '#FFFFFF',
      letterSpacing: -0.3,
      paddingLeft: 4,
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: HERO_MUTED,
      lineHeight: 18,
      paddingLeft: 4,
      marginBottom: 4,
    },
    orderNumber: {
      fontFamily: fonts.bold,
      fontSize: 28,
      color: MaytechOrange,
      letterSpacing: 0.5,
      paddingLeft: 4,
      fontVariant: ['tabular-nums'],
    },
    internalId: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: HERO_MUTED,
      paddingLeft: 4,
    },
  });
}
