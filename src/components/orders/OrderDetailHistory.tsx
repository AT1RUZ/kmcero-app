/**
 * Historial de cambios: eventos derivados de campos del pedido (sin API de timeline).
 * Siempre visible; estado vacío si no hay fechas.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BuyerOrder } from '../../api/orders';
import { formatDateTime, orderStatusLabel, t } from '../../i18n';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type HistoryEntry = {
  id: string;
  title: string;
  detail?: string | null;
  at: string;
};

type Props = {
  order: BuyerOrder;
};

export function buildHistoryEntries(order: BuyerOrder): HistoryEntry[] {
  const entries: HistoryEntry[] = [];
  if (order.createdAt) {
    entries.push({
      id: 'created',
      title: t('order_receipt_history_created'),
      detail: order.status ? orderStatusLabel(order.status) : null,
      at: order.createdAt,
    });
  }
  if (order.paidAt) {
    entries.push({
      id: 'paid',
      title: t('order_receipt_history_paid'),
      at: order.paidAt,
    });
  }
  if (order.shippedAt) {
    entries.push({
      id: 'shipped',
      title: t('order_receipt_history_shipped'),
      at: order.shippedAt,
    });
  }
  if (order.deliveredAt) {
    entries.push({
      id: 'delivered',
      title: t('order_receipt_history_delivered'),
      at: order.deliveredAt,
    });
  }
  if (order.cancelledAt) {
    entries.push({
      id: 'cancelled',
      title: t('order_receipt_history_cancelled'),
      detail: order.cancellationReason,
      at: order.cancelledAt,
    });
  }
  entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return entries;
}

export function OrderDetailHistory({ order }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const entries = useMemo(() => buildHistoryEntries(order), [order]);

  return (
    <View style={styles.card} testID="order-receipt-history">
      <Text style={styles.sectionLabel}>{t('order_receipt_history')}</Text>
      {entries.length === 0 ? (
        <Text style={styles.empty}>{t('order_receipt_history_empty')}</Text>
      ) : (
        <View style={styles.list}>
          {entries.map((entry) => (
            <View key={entry.id} style={styles.entry}>
              <View style={styles.dot} />
              <View style={styles.entryBody}>
                <Text style={styles.entryTitle}>{entry.title}</Text>
                <Text style={styles.entryAt}>{formatDateTime(entry.at)}</Text>
                {entry.detail ? (
                  <Text style={styles.entryDetail}>
                    {entry.id === 'cancelled'
                      ? `${t('order_cancel_reason_label')}: ${entry.detail}`
                      : entry.detail}
                  </Text>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.md,
      gap: 10,
    },
    sectionLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.mutedForeground,
      letterSpacing: 0.7,
      textTransform: 'uppercase',
    },
    empty: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
    },
    list: { gap: 12 },
    entry: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'flex-start',
    },
    dot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.accent,
      marginTop: 5,
    },
    entryBody: { flex: 1, gap: 2 },
    entryTitle: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
    },
    entryAt: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    entryDetail: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      marginTop: 2,
      lineHeight: 17,
    },
  });
}
