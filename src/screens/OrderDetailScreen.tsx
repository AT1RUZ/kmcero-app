/**
 * Detalle de pedido (P7 / C13): pantalla aparte desde tab Pedidos.
 * Paridad web: ítems, totales, shipping, TM, PIN/QR, cancel + refund + print/share.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  canCancelOrder,
  canResumeTransfermovilPayment,
  cancelOrder,
  isOrderPaid,
  isTransfermovilMethod,
  mergeOrderItemsPreferringPickupPins,
  requestOrderRefund,
  type BuyerOrder,
} from '../api/orders';
import {
  clearActiveTmPay,
  resumeTransfermovilPaySession,
} from '../api/purchase';
import { resolveMediaUrl } from '../api/shop';
import type { ClientPayResponse } from '../api/types';
import { OrderPickupQrBlock } from '../components/orders/OrderPickupQrBlock';
import { TransfermovilPayModal } from '../components/shop/TransfermovilPayModal';
import { Button } from '../components/ui/Button';
import { MediaImage } from '../components/ui/MediaImage';
import {
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  paymentStatusLabel,
  t,
  userErrorMessage,
} from '../i18n';
import {
  collectOrderPickupPins,
  orderDispatcherQrValue,
  orderHasPickupQrData,
  printOrderReceipt,
  shareOrderReceipt,
} from '../lib/orders/shareOrder';
import { useInvalidateShopCart } from '../query/shopQueries';
import {
  useInvalidateOrders,
  useOrderDetailQuery,
  useOrderRefundEligibilityQuery,
} from '../query/orderQueries';
import { logError } from '../telemetry/logger';
import { radius, type ColorTokens } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type ActionKind = 'cancel' | 'refund';

type Props = {
  orderId: string;
  onBack: () => void;
  /** Seed opcional desde el listado mientras carga el detalle. */
  initialOrder?: BuyerOrder | null;
};

/**
 * Prefiere el fetch de detalle; si el seed del listado trae PINs que el detalle perdió
 * (degradación de schema / shape multi-seller), reinyecta esos PINs en los ítems.
 */
function resolveDetailOrder(
  fetched: BuyerOrder | null | undefined,
  seed: BuyerOrder | null | undefined,
): BuyerOrder | null {
  if (!fetched) return seed ?? null;
  if (!seed || orderHasPickupQrData(fetched) || !orderHasPickupQrData(seed)) {
    return fetched;
  }
  return {
    ...fetched,
    items: mergeOrderItemsPreferringPickupPins(fetched.items, seed.items),
  };
}

export function OrderDetailScreen({ orderId, onBack, initialOrder }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const detailQuery = useOrderDetailQuery(orderId);
  const order = useMemo(
    () => resolveDetailOrder(detailQuery.data, initialOrder),
    [detailQuery.data, initialOrder],
  );
  const canCancel = order ? canCancelOrder(order) : false;
  const eligibilityQuery = useOrderRefundEligibilityQuery(orderId, Boolean(order) && isOrderPaid(order!));
  const invalidateOrders = useInvalidateOrders();
  const invalidateCart = useInvalidateShopCart();

  const [resuming, setResuming] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [tmPay, setTmPay] = useState<ClientPayResponse | null>(null);
  const [tmExpiresAt, setTmExpiresAt] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<ActionKind | null>(null);
  const [reason, setReason] = useState('');

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const pins = useMemo(() => (order ? collectOrderPickupPins(order) : []), [order]);

  const dispatcherQr = useMemo(
    () => (order ? orderDispatcherQrValue(order) : null),
    [order],
  );

  const shippingLines = useMemo(() => {
    const s = order?.shipping;
    if (!s) return [] as string[];
    return [s.name, s.address, [s.city, s.state, s.zip].filter(Boolean).join(', '), s.country, s.phone]
      .map((x) => x?.trim())
      .filter((x): x is string => Boolean(x));
  }, [order?.shipping]);

  const resumePayment = useCallback(async () => {
    if (!order || resuming) return;
    setResuming(true);
    try {
      const resumed = await resumeTransfermovilPaySession(order.orderNumber);
      if (resumed.paid || resumed.expired) {
        Alert.alert(t('pay_title'), t(resumed.paid ? 'order_already_paid' : 'order_pay_expired'));
        void invalidateOrders();
        void detailQuery.refetch();
        return;
      }
      setTmPay(resumed.pay);
      setTmExpiresAt(resumed.expiresAt ?? null);
    } catch (err) {
      logError(err, 'orderDetail.resumePay');
      Alert.alert(t('pay_title'), userErrorMessage(err, 'order_resume_failed'));
    } finally {
      setResuming(false);
    }
  }, [order, resuming, invalidateOrders, detailQuery]);

  const openReasonModal = (kind: ActionKind) => {
    setReason('');
    setReasonModal(kind);
  };

  const submitAction = async (kind: ActionKind, confirmedReason: string) => {
    if (!order || actionBusy) return;
    setActionBusy(true);
    try {
      if (kind === 'cancel') {
        await cancelOrder(order.id, confirmedReason);
        Alert.alert(t('order_cancel_title'), t('order_cancel_ok'));
      } else {
        await requestOrderRefund(order.id, confirmedReason);
        Alert.alert(t('order_refund_title'), t('order_refund_ok'));
      }
      void invalidateOrders();
      void detailQuery.refetch();
      void eligibilityQuery.refetch();
    } catch (err) {
      logError(err, kind === 'cancel' ? 'orderDetail.cancel' : 'orderDetail.refund');
      Alert.alert(
        kind === 'cancel' ? t('order_cancel_title') : t('order_refund_title'),
        userErrorMessage(err, kind === 'cancel' ? 'order_cancel_failed' : 'order_refund_failed'),
      );
    } finally {
      setActionBusy(false);
    }
  };

  const confirmAction = (kind: ActionKind) => {
    const trimmed = reason.trim();
    if (!trimmed) {
      Alert.alert(
        kind === 'cancel' ? t('order_cancel_title') : t('order_refund_title'),
        t('order_action_reason_required'),
      );
      return;
    }
    setReasonModal(null);
    Alert.alert(
      kind === 'cancel' ? t('order_cancel_confirm_title') : t('order_refund_confirm_title'),
      kind === 'cancel' ? t('order_cancel_confirm_body') : t('order_refund_confirm_body'),
      [
        { text: t('cancel'), style: 'cancel' },
        {
          text: kind === 'cancel' ? t('order_cancel_confirm_action') : t('order_refund_confirm_action'),
          style: 'destructive',
          onPress: () => void submitAction(kind, trimmed),
        },
      ],
    );
  };

  const shareReceipt = useCallback(async () => {
    if (!order || sharing) return;
    setSharing(true);
    try {
      const result = await shareOrderReceipt(order);
      if (!result.ok) {
        Alert.alert(t('order_share_action'), result.message || t('order_share_failed'));
      }
    } catch (err) {
      logError(err, 'orderDetail.share');
      Alert.alert(t('order_share_action'), userErrorMessage(err, 'order_share_failed'));
    } finally {
      setSharing(false);
    }
  }, [order, sharing]);

  const printReceipt = useCallback(async () => {
    if (!order || sharing) return;
    setSharing(true);
    try {
      const result = await printOrderReceipt(order);
      if (!result.ok) {
        Alert.alert(
          t('order_share_print_action'),
          result.reason === 'unsupported'
            ? t('order_share_print_unavailable')
            : result.message || t('order_share_failed'),
        );
      }
    } catch (err) {
      logError(err, 'orderDetail.print');
      Alert.alert(t('order_share_print_action'), userErrorMessage(err, 'order_share_failed'));
    } finally {
      setSharing(false);
    }
  }, [order, sharing]);

  const canResume = order ? canResumeTransfermovilPayment(order) : false;
  const refundEligible = eligibilityQuery.data?.eligible === true;
  const paid = order ? isOrderPaid(order) : false;

  let body: React.ReactNode;
  if (detailQuery.isPending && !order) {
    body = (
      <View style={styles.center} testID="order-detail-loading">
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.muted}>{t('order_detail_loading')}</Text>
      </View>
    );
  } else if (!order) {
    body = (
      <View style={styles.center} testID="order-detail-error">
        <Ionicons name="cloud-offline-outline" size={40} color={colors.mutedForeground} />
        <Text style={[styles.muted, { textAlign: 'center' }]}>
          {detailQuery.isError
            ? `${t('order_detail_error')}\n${userErrorMessage(detailQuery.error)}`
            : t('order_detail_not_found')}
        </Text>
        <Button onPress={() => void detailQuery.refetch()}>{t('common_retry')}</Button>
        <Button variant="outline" onPress={onBack}>
          {t('common_back')}
        </Button>
      </View>
    );
  } else {
    body = (
      <ScrollView
        testID="order-detail"
        contentContainerStyle={styles.body}
        refreshControl={
          <RefreshControl
            refreshing={detailQuery.isRefetching}
            onRefresh={() => {
              void detailQuery.refetch();
              void eligibilityQuery.refetch();
            }}
            colors={[colors.accent]}
          />
        }
      >
        <View style={styles.summaryBlock}>
          <Text style={styles.summaryNumber}>{t('order_number', { order: order.orderNumber })}</Text>
          {order.total !== null ? <Text style={styles.summaryTotal}>{formatMoney(order.total)}</Text> : null}
          {order.createdAt ? <Text style={styles.muted}>{formatDateTime(order.createdAt)}</Text> : null}
          <View style={styles.chipRow}>
            <StatusChip text={orderStatusLabel(order.status)} tone={statusTone(order.status)} />
            <StatusChip
              text={paymentStatusLabel(order.paymentStatus)}
              tone={paid ? 'success' : canResume ? 'warning' : 'neutral'}
            />
          </View>
          {order.paymentMethod ? (
            <Text style={styles.metaLine}>
              {t('order_method')}:{' '}
              {isTransfermovilMethod(order.paymentMethod) ? t('method_transfermovil') : order.paymentMethod}
            </Text>
          ) : null}
          {canResume && order.expiresAt ? (
            <Text style={styles.warn}>{t('order_expires', { date: formatDateTime(order.expiresAt) })}</Text>
          ) : null}
          {order.tmAwaitingStockReservation ? (
            <Text style={styles.warn}>{t('order_tm_awaiting_stock')}</Text>
          ) : null}
          {order.paidAt ? (
            <Text style={styles.metaLine}>
              {t('order_paid_at')}: {formatDateTime(order.paidAt)}
            </Text>
          ) : null}
          {order.cancelledAt ? (
            <Text style={styles.metaLine}>
              {t('order_cancelled_at')}: {formatDateTime(order.cancelledAt)}
            </Text>
          ) : null}
          {order.cancellationReason ? (
            <Text style={styles.metaLine}>
              {t('order_cancel_reason_label')}: {order.cancellationReason}
            </Text>
          ) : null}
        </View>

        {dispatcherQr || pins.length > 0 ? (
          <View style={styles.section} testID="order-pickup-section">
            <Text style={styles.sectionLabel}>{t('order_pickup_section')}</Text>
            {dispatcherQr ? (
              <OrderPickupQrBlock
                pin={dispatcherQr}
                orderNumber={order.orderNumber}
                variant="minimal"
                testID={`order-dispatcher-qr-${order.orderNumber}`}
              />
            ) : null}
            {pins.map((p) => (
              <View key={p.pin} testID={`order-pin-${p.pin}`}>
                <Text style={styles.metaLine}>{t('order_pickup_pin', { pin: p.pin })}</Text>
                {p.label || p.expiresAt ? (
                  <Text style={styles.muted}>
                    {p.label ||
                      (p.expiresAt ? t('order_pin_expires', { date: formatDateTime(p.expiresAt) }) : '')}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {order.items.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{t('order_items')}</Text>
            {order.items.map((item) => (
              <View key={item.id} style={styles.item}>
                <MediaImage
                  uri={resolveMediaUrl(item.image)}
                  placeholder={require('../../assets/brand/placeholder2.webp')}
                  thumbnail
                  style={styles.thumb}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.itemTitle} numberOfLines={2}>
                    {item.title}
                  </Text>
                  <Text style={styles.muted}>
                    {item.unitPrice !== null
                      ? t('order_item_line', { qty: item.quantity, price: formatMoney(item.unitPrice) })
                      : `× ${item.quantity}`}
                  </Text>
                  {item.deliveryMethod ? (
                    <Text style={styles.muted}>{t('order_delivery_method', { method: item.deliveryMethod })}</Text>
                  ) : null}
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('order_total')}</Text>
          {order.subtotal !== null ? (
            <DetailRow label={t('order_subtotal')} value={formatMoney(order.subtotal)} />
          ) : null}
          {order.shippingCost !== null ? (
            <DetailRow label={t('order_shipping_cost')} value={formatMoney(order.shippingCost)} />
          ) : null}
          {order.total !== null ? (
            <DetailRow label={t('order_total')} value={formatMoney(order.total)} emphasize />
          ) : null}
        </View>

        {shippingLines.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.sectionLabel}>{t('order_shipping')}</Text>
            {shippingLines.map((line) => (
              <Text key={line} style={styles.shippingLine}>
                {line}
              </Text>
            ))}
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.sectionLabel}>{t('order_receipt_actions')}</Text>
          <View style={styles.shareRow}>
            <Button
              variant="outline"
              onPress={() => void shareReceipt()}
              loading={sharing}
              disabled={sharing}
              style={{ flex: 1 }}
              testID="order-share"
            >
              {t('order_share_action')}
            </Button>
            <Button
              variant="secondary"
              onPress={() => void printReceipt()}
              loading={sharing}
              disabled={sharing}
              style={{ flex: 1 }}
              testID="order-print"
            >
              {t('order_share_print_action')}
            </Button>
          </View>
        </View>

        {canResume ? (
          <View style={styles.resumeBox}>
            <Text style={styles.resumeHint}>{t('order_resume_hint')}</Text>
            <Button onPress={() => void resumePayment()} loading={resuming} testID="order-resume-pay">
              {t('order_resume_pay')}
            </Button>
          </View>
        ) : null}

        {refundEligible ? (
          <View style={styles.actionBox}>
            {eligibilityQuery.data?.amount != null ? (
              <Text style={styles.muted}>
                {t('order_refund_amount', { amount: formatMoney(eligibilityQuery.data.amount) })}
              </Text>
            ) : null}
            {eligibilityQuery.data?.eligibleUntil ? (
              <Text style={styles.muted}>
                {t('order_refund_until', { date: formatDateTime(eligibilityQuery.data.eligibleUntil) })}
              </Text>
            ) : null}
            <Button
              variant="outline"
              onPress={() => openReasonModal('refund')}
              disabled={actionBusy}
              testID="order-refund"
            >
              {t('order_refund_action')}
            </Button>
          </View>
        ) : eligibilityQuery.data && !eligibilityQuery.data.eligible && eligibilityQuery.data.reason ? (
          <Text style={styles.muted}>{eligibilityQuery.data.reason}</Text>
        ) : null}

        {canCancel ? (
          <Button
            variant="destructive"
            onPress={() => openReasonModal('cancel')}
            loading={actionBusy}
            disabled={actionBusy}
            testID="order-cancel"
          >
            {t('order_cancel_action')}
          </Button>
        ) : null}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('common_back')}
          testID="order-detail-back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.foreground} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {t('order_detail_title')}
        </Text>
        <View style={{ width: 22 }} />
      </View>

      {body}

      <ReasonModal
        visible={reasonModal !== null}
        kind={reasonModal}
        value={reason}
        onChange={setReason}
        onClose={() => setReasonModal(null)}
        onConfirm={() => reasonModal && confirmAction(reasonModal)}
        busy={actionBusy}
      />

      <TransfermovilPayModal
        visible={tmPay !== null}
        pay={tmPay}
        expiresAt={tmExpiresAt}
        onClose={() => {
          setTmPay(null);
          setTmExpiresAt(null);
          void invalidateOrders();
          void detailQuery.refetch();
        }}
        onPaid={() => {
          void clearActiveTmPay();
          void invalidateOrders();
          void invalidateCart();
          void detailQuery.refetch();
        }}
      />
    </SafeAreaView>
  );
}

function statusTone(status: string | null): 'neutral' | 'success' | 'warning' | 'danger' {
  const s = (status ?? '').toUpperCase();
  if (s === 'CANCELLED' || s === 'REFUNDED') return 'danger';
  if (s === 'DELIVERED' || s === 'COMPLETED' || s === 'CONFIRMED' || s === 'READY_FOR_PICKUP') {
    return 'success';
  }
  if (s === 'PENDING' || s === 'PROCESSING' || s === 'SHIPPED') return 'warning';
  return 'neutral';
}

function StatusChip({
  text,
  tone,
}: {
  text: string;
  tone: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const toneColor =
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
        styles.chip,
        tone === 'success' && styles.chipSuccess,
        tone === 'warning' && styles.chipWarning,
        tone === 'danger' && styles.chipDanger,
      ]}
    >
      <Text style={[styles.chipText, { color: toneColor }]}>{text}</Text>
    </View>
  );
}

function DetailRow({
  label,
  value,
  emphasize,
}: {
  label: string;
  value: string;
  emphasize?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={[styles.detailValue, emphasize && styles.detailValueStrong]}>{value}</Text>
    </View>
  );
}

function ReasonModal({
  visible,
  kind,
  value,
  onChange,
  onClose,
  onConfirm,
  busy,
}: {
  visible: boolean;
  kind: ActionKind | null;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const title = kind === 'refund' ? t('order_refund_title') : t('order_cancel_title');
  const hint = kind === 'refund' ? t('order_refund_reason_hint') : t('order_cancel_reason_hint');
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.modalBackdrop} onPress={onClose} accessibilityRole="button" />
        <View style={styles.modalSheet} testID="order-reason-modal">
          <Text style={styles.modalTitle}>{title}</Text>
          <Text style={styles.muted}>{hint}</Text>
          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder={t('order_action_reason_placeholder')}
            placeholderTextColor={colors.mutedForeground}
            multiline
            style={styles.reasonInput}
            editable={!busy}
            testID="order-reason-input"
          />
          <View style={styles.modalActions}>
            <Button variant="outline" onPress={onClose} disabled={busy} style={{ flex: 1 }}>
              {t('cancel')}
            </Button>
            <Button
              variant={kind === 'cancel' ? 'destructive' : 'default'}
              onPress={onConfirm}
              loading={busy}
              style={{ flex: 1 }}
              testID="order-reason-confirm"
            >
              {t('common_continue')}
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    header: {
      height: 56,
      paddingHorizontal: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.card,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
      gap: 8,
    },
    headerTitle: {
      fontFamily: fonts.bold,
      fontSize: 17,
      color: colors.foreground,
      flex: 1,
      textAlign: 'center',
    },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: spacing.lg },
    muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
    body: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.lg,
      paddingBottom: spacing['3xl'],
      gap: spacing.lg,
    },
    summaryBlock: { gap: spacing.sm },
    summaryNumber: { fontFamily: fonts.bold, fontSize: 22, color: colors.foreground, letterSpacing: -0.3 },
    summaryTotal: { fontFamily: fonts.bold, fontSize: 20, color: colors.accent },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
    chip: {
      borderRadius: radius.full,
      paddingHorizontal: 10,
      paddingVertical: 4,
      backgroundColor: colors.secondary,
    },
    chipSuccess: { backgroundColor: colors.muted },
    chipWarning: { backgroundColor: colors.muted },
    chipDanger: { backgroundColor: colors.muted },
    chipText: { fontFamily: fonts.medium, fontSize: 12 },
    metaLine: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground },
    warn: { fontFamily: fonts.medium, fontSize: 12, color: colors.warning },
    section: { gap: spacing.sm },
    sectionLabel: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
      letterSpacing: 0.2,
    },
    detailRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      gap: 12,
      paddingVertical: 2,
    },
    detailLabel: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground },
    detailValue: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: colors.foreground,
      flexShrink: 1,
      textAlign: 'right',
    },
    detailValueStrong: { fontFamily: fonts.bold, fontSize: 15, color: colors.accent },
    shippingLine: { fontFamily: fonts.regular, fontSize: 13, color: colors.foreground, lineHeight: 18 },
    shareRow: { flexDirection: 'row', gap: 10 },
    item: {
      flexDirection: 'row',
      gap: 12,
      alignItems: 'center',
      paddingVertical: spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    thumb: { width: 48, height: 48, borderRadius: radius.md },
    itemTitle: { fontFamily: fonts.medium, fontSize: 14, color: colors.foreground },
    resumeBox: {
      gap: 8,
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.secondary,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    resumeHint: { fontFamily: fonts.regular, fontSize: 13, color: colors.warning, lineHeight: 18 },
    actionBox: { gap: 8 },
    modalRoot: { flex: 1, justifyContent: 'flex-end' },
    modalBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
    modalSheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      padding: spacing.lg,
      gap: 10,
      paddingBottom: spacing['2xl'],
    },
    modalTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.foreground },
    reasonInput: {
      minHeight: 88,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 12,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.foreground,
      textAlignVertical: 'top',
      backgroundColor: colors.background,
    },
    modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  });
}
