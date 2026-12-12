/**
 * «Mis pedidos»: listado `myOrders` 1:1 (P7.1 / C13).
 * Detalle en `OrderDetailScreen` (P7.2). TM huérfanos se retoman con pay-session.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import {
  canCancelOrder,
  canResumeTransfermovilPayment,
  cancelOrder,
  isOrderPaid,
  isTransfermovilMethod,
  mergeOrderPages,
  type BuyerOrder,
} from '../api/orders';
import { showErrorToast } from '../lib/feedback';
import {
  firstOrderPickupPin,
  orderDispatcherQrValue,
  orderHasPickupPin,
} from '../lib/orders/shareOrder';
import {
  clearActiveTmPay,
  hydrateActiveTmPay,
  listRememberedTmOrderNumbers,
  resumeTransfermovilPaySession,
} from '../api/purchase';
import type { ClientPayResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { InlineError, ListSkeleton, PageLoader } from '../components/feedback';
import { TransfermovilPayModal } from '../components/shop/TransfermovilPayModal';
import { Button } from '../components/ui/Button';
import {
  formatDateTime,
  formatMoney,
  orderStatusLabel,
  paymentStatusLabel,
  t,
  userErrorMessage,
} from '../i18n';
import type { NavigateFn, ScreenParams } from '../navigation/types';
import { useInvalidateShopCart } from '../query/shopQueries';
import { useInvalidateOrders, useMyOrdersQuery } from '../query/orderQueries';
import { OrderDetailScreen } from './OrderDetailScreen';
import { logError } from '../telemetry/logger';
import {
  BOTTOM_PILL_CONTENT_GAP,
  MaytechTextPrimary,
  radius,
  type ColorTokens,
} from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['pedidos'];
  /** Dentro de BuyerTabShell: sin botón atrás. */
  embeddedInTabs?: boolean;
};

export function OrdersScreen({ onNavigate, params, embeddedInTabs }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const auth = useAuth();
  const loggedIn = auth.hasToken && auth.status === 'authenticated';
  const ordersQuery = useMyOrdersQuery(loggedIn && auth.emailVerified);
  const invalidateOrders = useInvalidateOrders();
  const invalidateCart = useInvalidateShopCart();
  const orders = useMemo(() => mergeOrderPages(ordersQuery.data?.pages), [ordersQuery.data]);

  const [resumingId, setResumingId] = useState<string | null>(null);
  const [tmPay, setTmPay] = useState<ClientPayResponse | null>(null);
  const [tmExpiresAt, setTmExpiresAt] = useState<string | null>(null);
  const [localOrderNumbers, setLocalOrderNumbers] = useState<string[]>([]);
  const [cancelTarget, setCancelTarget] = useState<BuyerOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);
  const highlight = params?.highlightOrderNumber ?? null;
  const detailOrderId = params?.orderId?.trim() || null;
  const highlightOpened = useRef(false);

  const openOrderDetail = useCallback(
    (order: BuyerOrder) => {
      onNavigate('pedidos', {
        highlightOrderNumber: highlight ?? undefined,
        orderId: order.id,
      });
    },
    [onNavigate, highlight],
  );

  const closeOrderDetail = useCallback(() => {
    onNavigate('pedidos', {
      highlightOrderNumber: highlight ?? undefined,
    });
  }, [onNavigate, highlight]);

  useEffect(() => {
    if (detailOrderId) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onNavigate('shop');
      return true;
    });
    return () => sub.remove();
  }, [onNavigate, detailOrderId]);

  useEffect(() => {
    if (!loggedIn) return;
    let cancelled = false;
    void (async () => {
      const [remembered, active] = await Promise.all([
        listRememberedTmOrderNumbers().catch(() => [] as string[]),
        hydrateActiveTmPay().catch(() => null),
      ]);
      if (cancelled) return;
      setLocalOrderNumbers(remembered);
      if (active) {
        setTmPay(active);
        setTmExpiresAt(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loggedIn]);

  // Tras un pago sin respuesta: abrir el detalle del pedido señalado cuando aparezca.
  useEffect(() => {
    if (!highlight || highlightOpened.current || detailOrderId) return;
    const match = orders.find((o) => o.orderNumber === highlight);
    if (match) {
      highlightOpened.current = true;
      openOrderDetail(match);
      return;
    }
    if (localOrderNumbers.includes(highlight)) {
      highlightOpened.current = true;
    }
  }, [highlight, orders, localOrderNumbers, detailOrderId, openOrderDetail]);

  const resumeByOrderNumber = useCallback(
    async (orderNumber: string, resumeKey = orderNumber) => {
      if (resumingId) return;
      setResumingId(resumeKey);
      try {
        const resumed = await resumeTransfermovilPaySession(orderNumber);
        if (resumed.paid || resumed.expired) {
          Alert.alert(t('pay_title'), t(resumed.paid ? 'order_already_paid' : 'order_pay_expired'));
          void invalidateOrders();
          setLocalOrderNumbers((prev) => prev.filter((n) => n !== orderNumber));
          return;
        }
        setTmPay(resumed.pay);
        setTmExpiresAt(resumed.expiresAt ?? null);
      } catch (err) {
        logError(err, 'orders.resumePay');
        showErrorToast(err, 'order_resume_failed');
      } finally {
        setResumingId(null);
      }
    },
    [invalidateOrders, resumingId],
  );

  const orphanLocalOrders = useMemo(() => {
    const known = new Set(orders.map((o) => o.orderNumber));
    const extras = localOrderNumbers.filter((n) => !known.has(n));
    if (highlight && !known.has(highlight) && !extras.includes(highlight)) {
      return [highlight, ...extras];
    }
    return extras;
  }, [orders, localOrderNumbers, highlight]);

  const openCancelModal = useCallback((order: BuyerOrder) => {
    setCancelReason('');
    setCancelTarget(order);
  }, []);

  const submitCancelFromList = useCallback(async (order: BuyerOrder, reason: string) => {
    if (cancelBusy) return;
    setCancelBusy(true);
    try {
      await cancelOrder(order.id, reason);
      Alert.alert(t('order_cancel_title'), t('order_cancel_ok'));
      void invalidateOrders();
    } catch (err) {
      logError(err, 'orders.cancel');
      Alert.alert(t('order_cancel_title'), userErrorMessage(err, 'order_cancel_failed'));
    } finally {
      setCancelBusy(false);
    }
  }, [cancelBusy, invalidateOrders]);

  const confirmCancelFromList = useCallback(() => {
    if (!cancelTarget) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      Alert.alert(t('order_cancel_title'), t('order_action_reason_required'));
      return;
    }
    const order = cancelTarget;
    setCancelTarget(null);
    Alert.alert(t('order_cancel_confirm_title'), t('order_cancel_confirm_body'), [
      { text: t('cancel'), style: 'cancel' },
      {
        text: t('order_cancel_confirm_action'),
        style: 'destructive',
        onPress: () => void submitCancelFromList(order, trimmed),
      },
    ]);
  }, [cancelTarget, cancelReason, submitCancelFromList]);

  const header = (
    <View style={styles.header}>
      {embeddedInTabs ? (
        <View style={{ width: 22 }} />
      ) : (
        <Pressable
          onPress={() => onNavigate('shop')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t('back_to_shop')}
          testID="orders-back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.foreground} />
        </Pressable>
      )}
      <Text style={styles.headerTitle}>{t('orders_title')}</Text>
      <View style={{ width: 22 }} />
    </View>
  );

  let body: React.ReactNode;
  if (!loggedIn) {
    body = (
      <CenteredMessage
        icon="lock-closed-outline"
        text={t('orders_login_required')}
        actionLabel={t('login_action')}
        onAction={() => onNavigate('login')}
      />
    );
  } else if (!auth.emailVerified) {
    body = (
      <CenteredMessage
        icon="mail-outline"
        text={t('orders_verify_email')}
        actionLabel={t('shop_verify_action')}
        onAction={() => onNavigate('verificarEmail')}
      />
    );
  } else if (ordersQuery.isPending) {
    body = (
      <ListSkeleton
        rows={6}
        testID="orders-loading"
        accessibilityLabel={t('orders_loading')}
      />
    );
  } else if (ordersQuery.isError && orders.length === 0) {
    body = (
      <CenteredMessage
        icon="cloud-offline-outline"
        text={`${t('orders_error')}\n${userErrorMessage(ordersQuery.error)}`}
        actionLabel={t('common_retry')}
        onAction={() => void ordersQuery.refetch()}
        testID="orders-error"
      />
    );
  } else {
    body = (
      <FlatList
        testID="orders-list"
        data={orders}
        keyExtractor={(o) => o.id}
        contentContainerStyle={[
          styles.listContent,
          embeddedInTabs && { paddingBottom: BOTTOM_PILL_CONTENT_GAP + spacing.md },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={ordersQuery.isRefetching && !ordersQuery.isFetchingNextPage}
            onRefresh={() => void ordersQuery.refetch()}
            colors={[colors.accent]}
          />
        }
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (ordersQuery.hasNextPage && !ordersQuery.isFetchingNextPage && !ordersQuery.isError) {
            void ordersQuery.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          <>
            {ordersQuery.isError ? (
              <InlineError
                message={`${t('orders_stale')}\n${userErrorMessage(ordersQuery.error)}`}
                onRetry={() => void ordersQuery.refetch()}
                testID="orders-stale-error"
                style={{ marginBottom: spacing.sm }}
              />
            ) : null}
            {orphanLocalOrders.length > 0 ? (
              <View style={styles.localBox} testID="orders-local-pending">
                <Text style={styles.stale}>{t('orders_local_pending_hint')}</Text>
                {orphanLocalOrders.map((orderNumber) => (
                  <View key={orderNumber} style={styles.localRow}>
                    <Text style={styles.rowTitle}>{t('order_number', { order: orderNumber })}</Text>
                    <Button
                      onPress={() => void resumeByOrderNumber(orderNumber)}
                      loading={resumingId === orderNumber}
                      testID={`order-resume-local-${orderNumber}`}
                    >
                      {t('order_resume_pay')}
                    </Button>
                  </View>
                ))}
              </View>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <View style={styles.center} testID="orders-empty">
            <Ionicons name="receipt-outline" size={40} color={colors.mutedForeground} />
            <Text style={styles.emptyTitle}>{t('orders_empty_title')}</Text>
            <Text style={styles.muted}>{t('orders_empty_desc')}</Text>
            <Button variant="outline" onPress={() => onNavigate('shop')}>
              {t('back_to_shop')}
            </Button>
          </View>
        }
        ListFooterComponent={
          ordersQuery.isFetchingNextPage ? (
            <PageLoader compact testID="orders-loading-more" label={t('loading_more')} />
          ) : ordersQuery.hasNextPage ? (
            <Button
              variant="outline"
              onPress={() => void ordersQuery.fetchNextPage()}
              style={{ marginTop: 8 }}
              testID="orders-load-more"
            >
              {t('orders_load_more')}
            </Button>
          ) : undefined
        }
        renderItem={({ item }) => (
          <OrderRow
            order={item}
            highlighted={item.orderNumber === highlight}
            onPress={() => openOrderDetail(item)}
            onCancel={canCancelOrder(item) ? () => openCancelModal(item) : undefined}
            onResume={
              canResumeTransfermovilPayment(item)
                ? () => void resumeByOrderNumber(item.orderNumber, item.id)
                : undefined
            }
            resuming={resumingId === item.id}
          />
        )}
      />
    );
  }

  if (detailOrderId && loggedIn && auth.emailVerified) {
    const seed = orders.find((o) => o.id === detailOrderId) ?? null;
    return (
      <OrderDetailScreen
        orderId={detailOrderId}
        onBack={closeOrderDetail}
        initialOrder={seed}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {header}
      {body}

      <ListCancelModal
        visible={cancelTarget !== null}
        value={cancelReason}
        onChange={setCancelReason}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancelFromList}
        busy={cancelBusy}
      />

      <TransfermovilPayModal
        visible={tmPay !== null}
        pay={tmPay}
        expiresAt={tmExpiresAt}
        onClose={() => {
          setTmPay(null);
          setTmExpiresAt(null);
          void invalidateOrders();
        }}
        onPaid={() => {
          void clearActiveTmPay();
          void invalidateOrders();
          void invalidateCart();
        }}
      />
    </SafeAreaView>
  );
}

function CenteredMessage(props: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  text: string;
  actionLabel: string;
  onAction: () => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.center} testID={props.testID}>
      <Ionicons name={props.icon} size={40} color={colors.mutedForeground} />
      <Text style={[styles.muted, { textAlign: 'center' }]}>{props.text}</Text>
      <Button onPress={props.onAction}>{props.actionLabel}</Button>
    </View>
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

function OrderRow({
  order,
  highlighted,
  onPress,
  onCancel,
  onResume,
  resuming,
}: {
  order: BuyerOrder;
  highlighted: boolean;
  onPress: () => void;
  onCancel?: () => void;
  onResume?: () => void;
  resuming?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const pending = canResumeTransfermovilPayment(order);
  const paid = isOrderPaid(order);
  const cancellable = Boolean(onCancel);
  const pickupPin = firstOrderPickupPin(order);
  const qrValue = orderDispatcherQrValue(order);
  const hasPin = orderHasPickupPin(order);
  const tmMethod = isTransfermovilMethod(order.paymentMethod);

  return (
    <View
      style={[styles.row, highlighted && styles.rowHighlight]}
      testID={`order-row-${order.orderNumber}`}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={t('orders_view_detail')}
        style={({ pressed }) => [styles.rowMain, pressed && { opacity: 0.85 }]}
      >
        <View style={styles.rowTop}>
          <Text style={styles.rowTitle}>{t('order_number', { order: order.orderNumber })}</Text>
          {order.total !== null ? <Text style={styles.rowTotal}>{formatMoney(order.total)}</Text> : null}
        </View>
        {order.createdAt ? <Text style={styles.muted}>{formatDateTime(order.createdAt)}</Text> : null}
        <View style={styles.badges}>
          <Badge text={orderStatusLabel(order.status)} tone={statusTone(order.status)} />
          <Badge
            text={pending ? t('orders_pending_badge') : paymentStatusLabel(order.paymentStatus)}
            tone={paid ? 'success' : pending ? 'warning' : 'neutral'}
          />
          {tmMethod ? <Badge text={t('method_transfermovil')} tone={pending ? 'warning' : 'neutral'} /> : null}
          {cancellable ? <Badge text={t('orders_cancelable_badge')} tone="neutral" /> : null}
          {hasPin ? <Badge text={t('orders_has_pin_badge')} tone="success" /> : null}
        </View>
        {order.tmAwaitingStockReservation ? (
          <Text style={styles.tmWarn} testID={`order-tm-awaiting-${order.orderNumber}`}>
            {t('order_tm_awaiting_stock')}
          </Text>
        ) : null}
        {pending && order.expiresAt ? (
          <Text style={styles.tmWarn}>{t('order_expires', { date: formatDateTime(order.expiresAt) })}</Text>
        ) : null}
        {qrValue ? (
          <View style={styles.listQr} testID={`order-list-qr-${order.orderNumber}`}>
            <QRCode value={qrValue} size={88} backgroundColor="#FFFFFF" color={MaytechTextPrimary} />
            <Text style={styles.muted}>{t('order_qr_number_caption', { order: qrValue })}</Text>
            {pickupPin ? (
              <Text style={styles.muted}>{t('order_qr_pin_caption', { pin: pickupPin })}</Text>
            ) : null}
          </View>
        ) : null}
      </Pressable>
      <View style={styles.rowActions}>
        {onResume ? (
          <Button
            size="sm"
            onPress={onResume}
            loading={Boolean(resuming)}
            testID={`order-resume-${order.orderNumber}`}
            style={styles.rowActionBtn}
          >
            {t('order_resume_pay')}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="outline"
          onPress={onPress}
          testID={`order-detail-${order.orderNumber}`}
          style={styles.rowActionBtn}
        >
          {t('orders_view_detail')}
        </Button>
        {onCancel ? (
          <Button
            size="sm"
            variant="ghost"
            onPress={onCancel}
            testID={`order-cancel-entry-${order.orderNumber}`}
            style={styles.rowActionBtn}
          >
            {t('order_cancel_action')}
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function ListCancelModal({
  visible,
  value,
  onChange,
  onClose,
  onConfirm,
  busy,
}: {
  visible: boolean;
  value: string;
  onChange: (v: string) => void;
  onClose: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.modalBackdrop} onPress={onClose} accessibilityRole="button" />
        <View style={styles.modalSheet} testID="orders-cancel-modal">
          <Text style={styles.modalTitle}>{t('order_cancel_title')}</Text>
          <Text style={styles.muted}>{t('order_cancel_reason_hint')}</Text>
          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder={t('order_action_reason_placeholder')}
            placeholderTextColor={colors.mutedForeground}
            multiline
            style={styles.reasonInput}
            editable={!busy}
            testID="orders-cancel-reason"
          />
          <View style={styles.modalActions}>
            <Button variant="outline" onPress={onClose} disabled={busy} style={{ flex: 1 }}>
              {t('cancel')}
            </Button>
            <Button
              variant="destructive"
              onPress={onConfirm}
              loading={busy}
              style={{ flex: 1 }}
              testID="orders-cancel-confirm"
            >
              {t('common_continue')}
            </Button>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Badge({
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
        styles.badge,
        tone === 'success' && styles.badgeSuccess,
        tone === 'warning' && styles.badgeWarning,
        tone === 'danger' && styles.badgeDanger,
      ]}
    >
      <Text style={[styles.badgeText, { color: toneColor }]}>{text}</Text>
    </View>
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
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.foreground },
    center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: spacing.lg },
    muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground },
    emptyTitle: { fontFamily: fonts.semibold, fontSize: 16, color: colors.foreground },
    stale: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.warning,
      backgroundColor: colors.secondary,
      padding: 8,
      borderRadius: radius.md,
      marginBottom: 8,
    },
    localBox: { gap: 8, marginBottom: 10 },
    localRow: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 12,
      gap: 8,
      backgroundColor: colors.card,
    },
    listContent: { padding: spacing.md, gap: 10, flexGrow: 1 },
    row: {
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: 12,
      gap: 4,
    },
    rowHighlight: { borderColor: colors.accent, borderWidth: 2 },
    rowMain: { gap: 4 },
    rowTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
    rowTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground, flexShrink: 1 },
    rowTotal: { fontFamily: fonts.bold, fontSize: 14, color: colors.primary },
    badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
    badge: {
      backgroundColor: colors.secondary,
      borderRadius: radius.full,
      paddingHorizontal: 10,
      paddingVertical: 3,
    },
    badgeSuccess: { backgroundColor: colors.muted },
    badgeWarning: { backgroundColor: colors.muted },
    badgeDanger: { backgroundColor: colors.muted },
    badgeText: { fontFamily: fonts.medium, fontSize: 11, color: colors.foreground },
    tmWarn: { fontFamily: fonts.medium, fontSize: 12, color: colors.warning, marginTop: 4 },
    listQr: {
      marginTop: 8,
      alignItems: 'center',
      gap: 6,
      padding: 10,
      borderRadius: radius.md,
      backgroundColor: colors.muted,
      borderWidth: 1,
      borderColor: colors.border,
      alignSelf: 'flex-start',
    },
    rowActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
    rowActionBtn: { flexGrow: 1, minWidth: 110 },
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
