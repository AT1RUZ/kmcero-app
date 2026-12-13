/**
 * Detalle / comprobante de pedido (P7 / C13).
 * Layout tipo web «Comprobante de pedido» con tokens Maytech (accent naranja).
 * ShopHeader arriba (como Tienda/Pedidos); «Mis pedidos» + acciones en el cuerpo.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '../api/errors';
import {
  canCancelOrder,
  canResumeTransfermovilPayment,
  cancelOrder,
  isOrderPaid,
  mergeOrderItemsPreferringPickupPins,
  requestOrderRefund,
  type BuyerOrder,
} from '../api/orders';
import {
  clearActiveTmPay,
  resumeTransfermovilPaySession,
} from '../api/purchase';
import type { ClientPayResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { OrderDetailHero } from '../components/orders/OrderDetailHero';
import { OrderDetailHistory } from '../components/orders/OrderDetailHistory';
import { OrderDetailMetaChips } from '../components/orders/OrderDetailMetaChips';
import { OrderDetailPartiesSection } from '../components/orders/OrderDetailPartiesSection';
import { OrderDetailPaymentSection } from '../components/orders/OrderDetailPaymentSection';
import { OrderDetailProductLines } from '../components/orders/OrderDetailProductLines';
import { OrderDetailReceiptFooter } from '../components/orders/OrderDetailReceiptFooter';
import { OrderDetailShippingTracking } from '../components/orders/OrderDetailShippingTracking';
import { OrderDetailStoresNote } from '../components/orders/OrderDetailStoresNote';
import { OrderDetailTotals } from '../components/orders/OrderDetailTotals';
import { OrderPdfActionSheet } from '../components/orders/OrderPdfActionSheet';
import { OrderPickupQrBlock } from '../components/orders/OrderPickupQrBlock';
import { EmailVerificationBanner } from '../components/gates/EmailVerificationBanner';
import { CartDrawer } from '../components/shop/CartDrawer';
import { HumanPassRenewModal } from '../components/shop/HumanPassRenewModal';
import { ShopHeader } from '../components/shop/ShopHeader';
import { TransfermovilPayModal } from '../components/shop/TransfermovilPayModal';
import { Button } from '../components/ui/Button';
import {
  formatDateTime,
  formatMoney,
  t,
  userErrorMessage,
} from '../i18n';
import { showConfirmDialog, showMessageToast } from '../lib/feedback';
import {
  collectOrderPickupPins,
  firstOrderPickupPin,
  orderHasPickupQrData,
  orderPickupQrPayload,
  printOrderReceipt,
  type PrintOrderPdfAction,
} from '../lib/orders/shareOrder';
import type { NavigateFn } from '../navigation/types';
import {
  useInvalidateShopCart,
  useMyCartShopQuery,
  useRemoveFromCartMutation,
  useUpdateCartItemMutation,
} from '../query/shopQueries';
import {
  useInvalidateOrders,
  useOrderDetailQuery,
  useOrderRefundEligibilityQuery,
} from '../query/orderQueries';
import { diag, logError } from '../telemetry/logger';
import {
  BOTTOM_PILL_CONTENT_GAP,
  BOTTOM_PILL_MIN_INSET,
  radius,
  type ColorTokens,
} from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type ActionKind = 'cancel' | 'refund';

type Props = {
  orderId: string;
  onBack: () => void;
  onNavigate: NavigateFn;
  /** Seed opcional desde el listado mientras carga el detalle. */
  initialOrder?: BuyerOrder | null;
  /** Dentro de BuyerTabShell: deja hueco para el BottomPill. */
  embeddedInTabs?: boolean;
};

/**
 * Prefiere el fetch de detalle; si el seed del listado trae PINs / shipping / totales
 * que el detalle perdió (degradación de schema), reinyecta lo disponible.
 */
function resolveDetailOrder(
  fetched: BuyerOrder | null | undefined,
  seed: BuyerOrder | null | undefined,
): BuyerOrder | null {
  if (!fetched) return seed ?? null;
  if (!seed) return fetched;
  const needPins = !firstOrderPickupPin(fetched) && Boolean(firstOrderPickupPin(seed));
  return {
    ...fetched,
    items: needPins
      ? mergeOrderItemsPreferringPickupPins(fetched.items, seed.items)
      : fetched.items,
    shipping: fetched.shipping ?? seed.shipping,
    subtotal: fetched.subtotal ?? seed.subtotal,
    shippingCost: fetched.shippingCost ?? seed.shippingCost,
    total: fetched.total ?? seed.total,
    trackingNumber: fetched.trackingNumber ?? seed.trackingNumber,
    carrier: fetched.carrier ?? seed.carrier,
    shippedAt: fetched.shippedAt ?? seed.shippedAt,
    deliveredAt: fetched.deliveredAt ?? seed.deliveredAt,
    fulfillments:
      fetched.fulfillments.length > 0 ? fetched.fulfillments : seed.fulfillments,
    subOrderCount: Math.max(fetched.subOrderCount, seed.subOrderCount),
  };
}

export function OrderDetailScreen({
  orderId,
  onBack,
  onNavigate,
  initialOrder,
  embeddedInTabs,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const { user } = auth;
  const loggedIn = auth.hasToken && auth.status === 'authenticated';
  /** Pill = height(64)+max(inset,12); CONTENT_GAP ya suma MIN_INSET+16 de aire. */
  const scrollBottomPad = embeddedInTabs
    ? BOTTOM_PILL_CONTENT_GAP +
      Math.max(0, insets.bottom - BOTTOM_PILL_MIN_INSET) +
      spacing.md
    : spacing['3xl'];
  const detailQuery = useOrderDetailQuery(orderId);
  const order = useMemo(
    () => resolveDetailOrder(detailQuery.data, initialOrder),
    [detailQuery.data, initialOrder],
  );
  const canCancel = order ? canCancelOrder(order) : false;
  const eligibilityQuery = useOrderRefundEligibilityQuery(
    orderId,
    Boolean(order) && isOrderPaid(order!),
  );
  const invalidateOrders = useInvalidateOrders();
  const invalidateCart = useInvalidateShopCart();

  const cartEnabled = Boolean(loggedIn && auth.emailVerified);
  const cartQuery = useMyCartShopQuery(cartEnabled);
  const updateMutation = useUpdateCartItemMutation();
  const removeMutation = useRemoveFromCartMutation();
  const cart = cartQuery.data;
  const cartItems = cart?.items ?? [];
  const cartCount = cart?.itemCount ?? cartItems.reduce((n, l) => n + l.quantity, 0);
  const refetchCart = cartQuery.refetch;

  const [cartOpen, setCartOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewMessage, setRenewMessage] = useState<string | undefined>(undefined);
  const [resuming, setResuming] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [tmPay, setTmPay] = useState<ClientPayResponse | null>(null);
  const [tmExpiresAt, setTmExpiresAt] = useState<string | null>(null);
  const [reasonModal, setReasonModal] = useState<ActionKind | null>(null);
  const [reason, setReason] = useState('');

  const openCart = useCallback(() => {
    setCartOpen(true);
    if (!cartEnabled) return;
    diag('cart', 'open refetch', { source: 'orderDetail' });
    void refetchCart();
  }, [cartEnabled, refetchCart]);

  const openHumanPass = useCallback((message?: string) => {
    setRenewMessage(message);
    setRenewOpen(true);
  }, []);
  const closeHumanPass = useCallback(() => {
    setRenewOpen(false);
    setRenewMessage(undefined);
  }, []);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onBack();
      return true;
    });
    return () => sub.remove();
  }, [onBack]);

  const pins = useMemo(() => (order ? collectOrderPickupPins(order) : []), [order]);

  const resumePayment = useCallback(async () => {
    if (!order || resuming) return;
    setResuming(true);
    try {
      const resumed = await resumeTransfermovilPaySession(order.orderNumber);
      if (resumed.paid || resumed.expired) {
        showMessageToast(
          t(resumed.paid ? 'order_already_paid' : 'order_pay_expired'),
          resumed.paid ? 'success' : 'info',
        );
        void invalidateOrders();
        void detailQuery.refetch();
        return;
      }
      setTmPay(resumed.pay);
      setTmExpiresAt(resumed.expiresAt ?? null);
    } catch (err) {
      logError(err, 'orderDetail.resumePay');
      showMessageToast(userErrorMessage(err, 'order_resume_failed'), 'error');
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
        showMessageToast(t('order_cancel_ok'), 'success');
      } else {
        await requestOrderRefund(order.id, confirmedReason);
        showMessageToast(t('order_refund_ok'), 'success');
      }
      void invalidateOrders();
      void detailQuery.refetch();
      void eligibilityQuery.refetch();
    } catch (err) {
      logError(err, kind === 'cancel' ? 'orderDetail.cancel' : 'orderDetail.refund');
      showMessageToast(
        userErrorMessage(err, kind === 'cancel' ? 'order_cancel_failed' : 'order_refund_failed'),
        'error',
      );
    } finally {
      setActionBusy(false);
    }
  };

  const confirmAction = (kind: ActionKind) => {
    const trimmed = reason.trim();
    if (!trimmed) {
      showMessageToast(t('order_action_reason_required'), 'info');
      return;
    }
    // cancelOrder exige String!; nunca enviar vacío (fallback i18n por seguridad).
    const confirmedReason =
      kind === 'cancel' ? trimmed || t('order_cancel_reason_default') : trimmed;
    setReasonModal(null);
    showConfirmDialog({
      title: kind === 'cancel' ? t('order_cancel_confirm_title') : t('order_refund_confirm_title'),
      message: kind === 'cancel' ? t('order_cancel_confirm_body') : t('order_refund_confirm_body'),
      confirmLabel:
        kind === 'cancel' ? t('order_cancel_confirm_action') : t('order_refund_confirm_action'),
      destructive: true,
      testID: kind === 'cancel' ? 'order-cancel-confirm' : 'order-refund-confirm',
      onConfirm: () => void submitAction(kind, confirmedReason),
    });
  };

  const [pdfSheetVisible, setPdfSheetVisible] = useState(false);
  const pdfChooseRef = useRef<{
    resolve: (action: PrintOrderPdfAction) => void;
  } | null>(null);

  const choosePdfAction = useCallback((): Promise<PrintOrderPdfAction> => {
    return new Promise((resolve) => {
      pdfChooseRef.current = { resolve };
      setPdfSheetVisible(true);
    });
  }, []);

  const onPdfSheetSelect = useCallback((action: PrintOrderPdfAction) => {
    setPdfSheetVisible(false);
    const pending = pdfChooseRef.current;
    pdfChooseRef.current = null;
    pending?.resolve(action);
  }, []);

  const printReceipt = useCallback(async () => {
    if (!order || sharing) return;
    setSharing(true);
    try {
      const result = await printOrderReceipt(order, undefined, {
        chooseAction: choosePdfAction,
      });
      if (!result.ok) {
        showMessageToast(
          result.reason === 'unsupported'
            ? t('order_share_print_unavailable')
            : result.message || t('order_share_pdf_save_failed'),
          'error',
        );
        return;
      }
      if (result.via === 'saved') {
        showMessageToast(t('order_share_pdf_saved'), 'success');
      }
    } catch (err) {
      logError(err, 'orderDetail.print');
      showMessageToast(userErrorMessage(err, 'order_share_failed'), 'error');
    } finally {
      setSharing(false);
    }
  }, [choosePdfAction, order, sharing]);

  const canResume = order ? canResumeTransfermovilPayment(order) : false;
  const refundEligible = eligibilityQuery.data?.eligible === true;

  const actionsBar = (
    <View style={styles.actionsBar} testID="order-detail-actions">
      <Pressable
        onPress={onBack}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={t('order_receipt_back')}
        style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.75 }]}
        testID="order-detail-back"
      >
        <Ionicons name="arrow-back" size={20} color={colors.foreground} />
        <Text style={styles.backText} numberOfLines={1}>
          {t('order_receipt_back')}
        </Text>
      </Pressable>

      <View style={styles.topActions}>
        {order && canCancel ? (
          <Pressable
            onPress={() => openReasonModal('cancel')}
            disabled={actionBusy}
            accessibilityRole="button"
            accessibilityLabel={t('order_cancel_action')}
            style={({ pressed }) => [
              styles.cancelOutline,
              pressed && !actionBusy && { opacity: 0.8 },
              actionBusy && { opacity: 0.5 },
            ]}
            testID="order-cancel"
          >
            <Ionicons name="close-circle-outline" size={16} color={colors.destructive} />
            <Text style={styles.cancelOutlineText} numberOfLines={1}>
              {t('order_cancel_action')}
            </Text>
          </Pressable>
        ) : null}

        {order ? (
          <Pressable
            onPress={() => void printReceipt()}
            disabled={sharing}
            accessibilityRole="button"
            accessibilityLabel={t('order_share_print_action')}
            style={({ pressed }) => [
              styles.printOutline,
              pressed && !sharing && { opacity: 0.85 },
              sharing && { opacity: 0.5 },
            ]}
            testID="order-print"
          >
            <Ionicons name="print-outline" size={16} color={colors.primary} />
            <Text style={styles.printOutlineText} numberOfLines={1}>
              {t('order_share_print_action')}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );

  let body: React.ReactNode;
  if (detailQuery.isPending && !order) {
    body = (
      <View style={styles.bodyFlex} testID="order-detail-loading">
        <View style={styles.bodyPad}>{actionsBar}</View>
        <View style={styles.center}>
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.muted}>{t('order_detail_loading')}</Text>
        </View>
      </View>
    );
  } else if (!order) {
    body = (
      <View style={styles.bodyFlex} testID="order-detail-error">
        <View style={styles.bodyPad}>{actionsBar}</View>
        <View style={styles.center}>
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
      </View>
    );
  } else {
    body = (
      <ScrollView
        testID="order-detail"
        contentContainerStyle={[styles.body, { paddingBottom: scrollBottomPad }]}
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
        {actionsBar}

        <OrderDetailHero orderNumber={order.orderNumber} orderId={order.id} />

        <OrderDetailMetaChips order={order} />

        <OrderDetailPartiesSection
          buyer={{ name: user?.name, email: user?.email }}
          shipping={order.shipping}
          document={order.shipping?.identityCard ?? user?.identityCard}
        />

        <OrderDetailStoresNote order={order} />

        <OrderDetailShippingTracking order={order} />

        <OrderDetailPaymentSection order={order} canResume={canResume} />

        {orderHasPickupQrData(order) ? (
          <OrderPickupQrBlock
            qrValue={orderPickupQrPayload(order)}
            pins={pins}
            orderNumber={order.orderNumber}
            variant="compact"
            testID="order-detail-qr-block"
          />
        ) : null}

        <OrderDetailProductLines items={order.items} />

        <OrderDetailTotals order={order} />

        {canResume ? (
          <View style={styles.resumeBox}>
            <Text style={styles.resumeHint}>{t('order_resume_hint')}</Text>
            <Button
              variant="accent"
              onPress={() => void resumePayment()}
              loading={resuming}
              testID="order-resume-pay"
            >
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
                {t('order_refund_until', {
                  date: formatDateTime(eligibilityQuery.data.eligibleUntil),
                })}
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

        <OrderDetailHistory order={order} />

        <OrderDetailReceiptFooter orderNumber={order.orderNumber} />
      </ScrollView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ShopHeader
        onNavigate={onNavigate}
        isLoggedIn={loggedIn}
        cartCount={cartCount}
        onCartPress={openCart}
      />
      <EmailVerificationBanner onNavigate={onNavigate} />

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

      <OrderPdfActionSheet visible={pdfSheetVisible} onSelect={onPdfSheetSelect} />

      <CartDrawer
        visible={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        expiresAt={cart?.expiresAt}
        totalOverride={cart?.total}
        busy={updateMutation.isPending || removeMutation.isPending}
        busyLabel={updateMutation.isPending ? t('cart_reservation_waiting') : null}
        loading={(cartQuery.isFetching || updateMutation.isPending) && cartItems.length === 0}
        refreshing={cartQuery.isFetching && cartItems.length > 0}
        canCheckout={cartEnabled}
        onExpired={() => {
          diag('cart', 'expired refetch', {
            expiresAt: cart?.expiresAt ?? null,
            source: 'orderDetail',
          });
          void refetchCart();
        }}
        onUpdateQty={(id, qty) => {
          void updateMutation.mutateAsync({ cartItemId: id, quantity: qty }).catch((err) => {
            if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
              openHumanPass();
              return;
            }
            logError(err, 'orderDetail.updateCartItem');
            showMessageToast(userErrorMessage(err, 'cart_update_failed'), 'error');
            void refetchCart();
          });
        }}
        onRemove={(id) => {
          void removeMutation.mutateAsync(id).catch((err) => {
            logError(err, 'orderDetail.removeFromCart');
            showMessageToast(userErrorMessage(err, 'cart_remove_failed'), 'error');
            void refetchCart();
          });
        }}
        onCheckout={() => {
          if (!loggedIn) {
            onNavigate('login');
            return;
          }
          setCartOpen(false);
          onNavigate('checkout');
        }}
      />

      <HumanPassRenewModal
        visible={renewOpen}
        onClose={closeHumanPass}
        onRenewed={() => {
          showMessageToast(t('human_pass_renewed_body'), 'success');
          void refetchCart();
        }}
        message={renewMessage}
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
              variant={kind === 'cancel' ? 'destructive' : 'accent'}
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
    actionsBar: {
      minHeight: 44,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    backBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 1,
      maxWidth: '42%',
      paddingVertical: 6,
      paddingRight: 4,
    },
    backText: {
      fontFamily: fonts.medium,
      fontSize: 14,
      color: colors.foreground,
      flexShrink: 1,
    },
    topActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      flexShrink: 1,
      justifyContent: 'flex-end',
    },
    cancelOutline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderWidth: 1,
      borderColor: colors.destructive,
      borderRadius: radius.md,
      paddingHorizontal: 10,
      paddingVertical: 7,
      maxWidth: 160,
    },
    cancelOutlineText: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.destructive,
      flexShrink: 1,
    },
    printOutline: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.background,
      borderRadius: radius.md,
      paddingHorizontal: 10,
      paddingVertical: 7,
      maxWidth: 160,
      borderWidth: 1,
      borderColor: colors.border,
    },
    printOutlineText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: colors.primary,
      flexShrink: 1,
    },
    bodyFlex: { flex: 1 },
    bodyPad: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
    },
    center: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 12,
      padding: spacing.lg,
    },
    muted: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
    },
    body: {
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.md,
      gap: spacing.md,
    },
    resumeBox: {
      gap: 8,
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    resumeHint: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.warning,
      lineHeight: 18,
    },
    actionBox: {
      gap: 8,
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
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
