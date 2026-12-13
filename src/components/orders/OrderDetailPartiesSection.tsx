/**
 * Comprador + Entrega y contacto.
 * La sección de entrega siempre se muestra; líneas ausentes usan "—".
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BuyerOrderShipping } from '../../api/orders';
import { t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

const MISSING = '—';

type BuyerInfo = {
  name?: string | null;
  email?: string | null;
};

type Props = {
  buyer?: BuyerInfo | null;
  shipping: BuyerOrderShipping | null;
  /** CI del perfil o del pedido (`shippingIdentityCard`). */
  document?: string | null;
};

export function OrderDetailPartiesSection({ buyer, shipping, document }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const buyerName = buyer?.name?.trim() || null;
  const buyerEmail = buyer?.email?.trim() || null;
  const showBuyer = Boolean(buyerName || buyerEmail);

  const recipient = shipping?.name?.trim() || null;
  const phone = shipping?.phone?.trim() || null;
  const doc = (document ?? shipping?.identityCard)?.trim() || null;
  const addressLine = shipping?.address?.trim() || null;
  const locality = [shipping?.city, shipping?.state, shipping?.zip]
    .map((x) => x?.trim())
    .filter((x): x is string => Boolean(x))
    .join(', ');
  const country = shipping?.country?.trim() || null;
  const addressDisplay = [addressLine, locality || null, country]
    .filter((x): x is string => Boolean(x))
    .join('\n');

  return (
    <View style={styles.grid} testID="order-receipt-parties">
      {showBuyer ? (
        <View style={styles.card}>
          <Text style={styles.sectionLabel}>{t('order_receipt_buyer')}</Text>
          {buyerName ? <Text style={styles.primary}>{buyerName}</Text> : null}
          {buyerEmail ? (
            <Field label={t('order_receipt_email')} value={buyerEmail} />
          ) : null}
        </View>
      ) : null}

      <View style={styles.card} testID="order-receipt-delivery">
        <Text style={styles.sectionLabel}>{t('order_receipt_delivery')}</Text>
        <Field label={t('order_receipt_recipient')} value={recipient || MISSING} />
        <Field label={t('order_receipt_address')} value={addressDisplay || MISSING} />
        <Field label={t('order_receipt_phone')} value={phone || MISSING} />
        {doc ? <Field label={t('order_receipt_document')} value={doc} /> : null}
      </View>
    </View>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <Text
        style={[styles.fieldValue, value === MISSING && styles.missing]}
        selectable={value !== MISSING}
      >
        {value}
      </Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    grid: {
      gap: spacing.sm,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
      gap: 8,
    },
    sectionLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.mutedForeground,
      letterSpacing: 0.7,
      textTransform: 'uppercase',
      marginBottom: 2,
    },
    primary: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.foreground,
    },
    field: { gap: 2 },
    fieldLabel: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    fieldValue: {
      fontFamily: fonts.medium,
      fontSize: 14,
      color: colors.foreground,
      lineHeight: 20,
    },
    missing: {
      color: colors.mutedForeground,
      fontFamily: fonts.regular,
    },
  });
}
