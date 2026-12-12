/**
 * Card de listado de pedidos (layout tipo referencia: header, tienda/total, pago, artículos, QR, CTA).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  canResumeTransfermovilPayment,
  enrichBuyerOrderPickupPins,
  isOrderPaid,
  isTransfermovilMethod,
  orderEligibleForPickupPinEnrichment,
  type BuyerOrder,
} from '../../api/orders';
import {
  formatCardMoney,
  formatOrderListTimestamp,
  orderPaymentNote,
  orderSellerSummary,
  paymentMethodBadgeLabel,
} from '../../lib/orders/orderListHelpers';
import {
  collectOrderPickupPins,
  firstOrderPickupPin,
  orderDispatcherQrValue,
  orderHasPickupQrData,
} from '../../lib/orders/shareOrder';
import {
  formatDateTime,
  orderStatusLabel,
  paymentStatusLabel,
  t,
} from '../../i18n';
import { diag } from '../../telemetry/logger';
import { radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';
import { OrderPickupQrBlock } from './OrderPickupQrBlock';

export type OrderListCardProps = {
  order: BuyerOrder;
  highlighted?: boolean;
  onPress: () => void;
  onCancel?: () => void;
  onResume?: () => void;
  resuming?: boolean;
  /** Cuando el card recupera PIN vía `order(id)`, avisa al padre (p. ej. parchear cache). */
  onOrderEnriched?: (order: BuyerOrder) => void;
};

function statusTone(status: string | null): 'neutral' | 'success' | 'warning' | 'danger' {
  const s = (status ?? '').toUpperCase();
  if (s === 'CANCELLED' || s === 'REFUNDED') return 'danger';
  if (s === 'DELIVERED' || s === 'COMPLETED' || s === 'CONFIRMED' || s === 'READY_FOR_PICKUP') {
    return 'success';
  }
  if (s === 'PENDING' || s === 'PROCESSING' || s === 'SHIPPED') return 'warning';
  return 'neutral';
}

function paymentBadgeText(order: BuyerOrder, pending: boolean): string {
  if (pending) return t('orders_pending_badge');
  const up = (order.paymentStatus ?? '').toUpperCase();
  if (up === 'COMPLETED' || up === 'PAID') return t('orders_card_pay_completed');
  return paymentStatusLabel(order.paymentStatus);
}

function methodIcon(
  method: string | null,
): React.ComponentProps<typeof Ionicons>['name'] {
  if (!method) return 'card-outline';
  if (isTransfermovilMethod(method)) return 'phone-portrait-outline';
  const m = method.toUpperCase().replace(/[\s_-]/g, '');
  if (m === 'POS' || m.includes('POS') || m.includes('TERMINAL')) return 'card-outline';
  if (m === 'CASH' || m.includes('EFECTIVO')) return 'cash-outline';
  return 'card-outline';
}

export function OrderListCard({
  order,
  highlighted,
  onPress,
  onCancel,
  onResume,
  resuming,
  onOrderEnriched,
}: OrderListCardProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [liveOrder, setLiveOrder] = useState(order);

  useEffect(() => {
    setLiveOrder(order);
  }, [order]);

  // Fallback: si el listado llegó sin PIN (logs: withPin:0), pedir detalle en background.
  useEffect(() => {
    if (orderHasPickupQrData(liveOrder)) return;
    if (!orderEligibleForPickupPinEnrichment(liveOrder)) return;
    let cancelled = false;
    void enrichBuyerOrderPickupPins(liveOrder).then((enriched) => {
      if (cancelled || !orderHasPickupQrData(enriched)) return;
      setLiveOrder(enriched);
      onOrderEnriched?.(enriched);
      diag('orders', 'OrderListCard.enriched', {
        orderNumber: enriched.orderNumber,
        pins: collectOrderPickupPins(enriched).map((p) => p.pin),
      });
    });
    return () => {
      cancelled = true;
    };
    // Solo reintentar al cambiar de pedido (evita loop si enrich no trae PIN).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveOrder.id]);

  const pending = canResumeTransfermovilPayment(liveOrder);
  const paid = isOrderPaid(liveOrder);
  const seller = orderSellerSummary(liveOrder);
  const methodLabel = paymentMethodBadgeLabel(liveOrder.paymentMethod);
  const payNote = orderPaymentNote(liveOrder, {
    pendingResume: pending,
    formatExpires: (iso) => formatDateTime(iso),
  });
  const pins = collectOrderPickupPins(liveOrder);
  const hasPin = orderHasPickupQrData(liveOrder);
  const dispatcherQr = orderDispatcherQrValue(liveOrder);
  const pickupPin = firstOrderPickupPin(liveOrder);

  if (__DEV__) {
    diag('orders', 'OrderListCard', {
      orderNumber: liveOrder.orderNumber,
      items: liveOrder.items.length,
      subOrderCount: liveOrder.subOrderCount,
      pins: pins.map((p) => p.pin),
      hasPin,
      status: liveOrder.status,
      paymentStatus: liveOrder.paymentStatus,
    });
  }

  return (
    <View
      style={[styles.card, highlighted && styles.cardHighlight]}
      testID={`order-row-${liveOrder.orderNumber}`}
    >
      <View style={styles.headerRow}>
        <Text style={styles.orderNumber} numberOfLines={1}>
          {t('orders_card_number', { order: liveOrder.orderNumber })}
        </Text>
        <StatusBadge text={orderStatusLabel(liveOrder.status)} tone={statusTone(liveOrder.status)} />
      </View>

      {liveOrder.createdAt ? (
        <Text style={styles.timestamp}>{formatOrderListTimestamp(liveOrder.createdAt)}</Text>
      ) : null}

      <View style={styles.storeTotalRow}>
        <View style={styles.storeCol}>
          <Text style={styles.sectionLabel}>{t('orders_card_store')}</Text>
          <View style={styles.storeIdentity}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{seller.initial}</Text>
            </View>
            <Text style={styles.storeName} numberOfLines={1}>
              {seller.name}
            </Text>
          </View>
        </View>
        <View style={styles.totalCol}>
          <Text style={styles.sectionLabel}>{t('orders_card_total')}</Text>
          <Text style={styles.totalValue}>
            {liveOrder.total !== null ? formatCardMoney(liveOrder.total) : '—'}
          </Text>
        </View>
      </View>

      <View style={styles.hairline} />

      <View style={styles.block}>
        <Text style={styles.sectionLabel}>{t('orders_card_payment')}</Text>
        <View style={styles.badgeRow}>
          <PayStatusBadge
            text={paymentBadgeText(liveOrder, pending)}
            success={paid && !pending}
            warning={pending}
          />
          {methodLabel ? (
            <MethodBadge
              text={methodLabel}
              icon={methodIcon(liveOrder.paymentMethod)}
            />
          ) : null}
        </View>
        {payNote ? <Text style={styles.payNote}>{payNote}</Text> : null}
      </View>

      {liveOrder.items.length > 0 ? (
        <View style={styles.block}>
          <Text style={styles.sectionLabel}>
            {t('orders_card_items', { count: liveOrder.items.length })}
          </Text>
          {liveOrder.items.map((item) => (
            <View key={item.id} style={styles.itemRow}>
              <Text style={styles.itemTitle} numberOfLines={2}>
                {item.title}
              </Text>
              <Text style={styles.itemQty}>
                {t('orders_card_item_qty', { qty: item.quantity })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {dispatcherQr ? (
        <OrderPickupQrBlock
          pin={dispatcherQr}
          expiresAt={pins[0]?.expiresAt}
          expirationLabel={
            pickupPin ? t('order_qr_pin_caption', { pin: pickupPin }) : pins[0]?.label
          }
          orderNumber={liveOrder.orderNumber}
          variant="compact"
          testID="order-list-qr-block"
        />
      ) : null}

      {onResume || onCancel ? (
        <View style={styles.actions}>
          {onResume ? (
            <Button
              size="sm"
              onPress={onResume}
              loading={Boolean(resuming)}
              testID={`order-resume-${liveOrder.orderNumber}`}
              style={styles.actionPrimary}
            >
              {t('order_resume_pay')}
            </Button>
          ) : null}
          {onCancel ? (
            <Button
              size="sm"
              variant="ghost"
              onPress={onCancel}
              testID={`order-cancel-entry-${liveOrder.orderNumber}`}
            >
              {t('order_cancel_action')}
            </Button>
          ) : null}
        </View>
      ) : null}

      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t('orders_card_view_detail')}
        style={({ pressed }) => [styles.cta, pressed && { opacity: 0.88 }]}
        testID={`order-detail-${liveOrder.orderNumber}`}
      >
        <Text style={styles.ctaText}>{t('orders_card_view_detail')}</Text>
      </Pressable>
    </View>
  );
}

function StatusBadge({
  text,
  tone,
}: {
  text: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
}) {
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
    <View style={styles.statusBadge}>
      <Text style={[styles.statusBadgeText, { color }]}>{text}</Text>
    </View>
  );
}

function PayStatusBadge({
  text,
  success,
  warning,
}: {
  text: string;
  success: boolean;
  warning: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View
      style={[
        styles.payBadge,
        success && styles.payBadgeSuccess,
        warning && styles.payBadgeWarning,
      ]}
    >
      <Text
        style={[
          styles.payBadgeText,
          success && { color: colors.white },
          warning && { color: colors.warning },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

function MethodBadge({
  text,
  icon,
}: {
  text: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.methodBadge}>
      <Ionicons name={icon} size={13} color={colors.accent} />
      <Text style={styles.methodBadgeText}>{text}</Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      padding: spacing.lg,
      gap: spacing.md,
      marginBottom: spacing.md,
    },
    cardHighlight: {
      borderColor: colors.accent,
      borderWidth: 1.5,
    },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    orderNumber: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.foreground,
      flexShrink: 1,
      letterSpacing: -0.3,
    },
    timestamp: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      marginTop: -spacing.xs,
    },
    storeTotalRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'flex-start',
      gap: spacing.md,
    },
    storeCol: { flex: 1, gap: 6, minWidth: 0 },
    totalCol: { alignItems: 'flex-end', gap: 4 },
    sectionLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.mutedForeground,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
    },
    storeIdentity: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      minWidth: 0,
    },
    avatar: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontFamily: fonts.bold,
      fontSize: 13,
      color: colors.foreground,
    },
    storeName: {
      fontFamily: fonts.bold,
      fontSize: 15,
      color: colors.foreground,
      flexShrink: 1,
    },
    totalValue: {
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.accent,
      letterSpacing: -0.4,
    },
    hairline: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.border,
      alignSelf: 'stretch',
    },
    block: { gap: 8 },
    badgeRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 8,
    },
    statusBadge: {
      backgroundColor: colors.secondary,
      borderRadius: radius.full,
      paddingHorizontal: 10,
      paddingVertical: 4,
    },
    statusBadgeText: {
      fontFamily: fonts.medium,
      fontSize: 12,
    },
    payBadge: {
      borderRadius: radius.full,
      paddingHorizontal: 10,
      paddingVertical: 5,
      backgroundColor: colors.secondary,
    },
    payBadgeSuccess: {
      backgroundColor: colors.success,
    },
    payBadgeWarning: {
      backgroundColor: colors.muted,
    },
    payBadgeText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: colors.foreground,
    },
    methodBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: radius.full,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderWidth: 1,
      borderColor: colors.accent,
      backgroundColor: 'transparent',
    },
    methodBadgeText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.accent,
    },
    payNote: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    itemRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    itemTitle: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
      flex: 1,
    },
    itemQty: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
    },
    actions: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    actionPrimary: { flexGrow: 1, minWidth: 120 },
    cta: {
      alignSelf: 'stretch',
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 14,
      borderRadius: radius.lg,
      backgroundColor: colors.foreground,
      marginTop: 2,
    },
    ctaText: {
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: colors.background,
    },
  });
}
