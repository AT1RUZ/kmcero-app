/**
 * «Mis pedidos»: listado `myOrders` 1:1 (P7.1 / C13).
 * Detalle en `OrderDetailScreen` (P7.2). TM huérfanos se retoman con pay-session.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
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
import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import {
  canCancelOrder,
  canResumeTransfermovilPayment,
  cancelOrder,
  mergeOrderPages,
  resetOrderSelectionLevels,
  type BuyerOrder,
} from '../api/orders';
import { diag } from '../telemetry/logger';
import { showConfirmDialog, showErrorToast, showMessageToast } from '../lib/feedback';
import {
  clearActiveTmPay,
  hydrateActiveTmPay,
  listRememberedTmOrderNumbers,
  resumeTransfermovilPaySession,
} from '../api/purchase';
import type { ClientPayResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { InlineError, PageLoader } from '../components/feedback';
import { OrderListCard } from '../components/orders/OrderListCard';
import { OrderListCardSkeleton } from '../components/orders/OrderListCardSkeleton';
import { ORDERS_FIRST_PAGE_SIZE } from '../query/ordersPaging';
import { EmailVerificationBanner } from '../components/gates/EmailVerificationBanner';
import { CartDrawer } from '../components/shop/CartDrawer';
import { HumanPassRenewModal } from '../components/shop/HumanPassRenewModal';
import { ShopHeader } from '../components/shop/ShopHeader';
import { TransfermovilPayModal } from '../components/shop/TransfermovilPayModal';
import { Button } from '../components/ui/Button';
import {
  t,
  userErrorMessage,
} from '../i18n';
import type { NavigateFn, ScreenParams } from '../navigation/types';
import { useHideOnScroll } from '../navigation/TabBarVisibility';
import { queryKeys } from '../query/keys';
import {
  useInvalidateShopCart,
  useMyCartShopQuery,
  useRemoveFromCartMutation,
  useUpdateCartItemMutation,
} from '../query/shopQueries';
import { useInvalidateOrders, useMyOrdersQuery } from '../query/orderQueries';
import { OrderDetailScreen } from './OrderDetailScreen';
import { logError } from '../telemetry/logger';
import {
  BOTTOM_PILL_CONTENT_GAP,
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
  const hideOnScroll = useHideOnScroll();
  const auth = useAuth();
  const loggedIn = auth.hasToken && auth.status === 'authenticated';
  const queryClient = useQueryClient();
  const ordersQuery = useMyOrdersQuery(loggedIn && auth.emailVerified);
  const invalidateOrders = useInvalidateOrders();
  const invalidateCart = useInvalidateShopCart();
  const orders = useMemo(() => mergeOrderPages(ordersQuery.data?.pages), [ordersQuery.data]);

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

  const openCart = useCallback(() => {
    setCartOpen(true);
    if (!cartEnabled) return;
    diag('cart', 'open refetch', { source: 'orders' });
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

  const patchEnrichedOrderInCache = useCallback(
    (enriched: BuyerOrder) => {
      queryClient.setQueryData<InfiniteData<BuyerOrder[]>>(queryKeys.orders.list(), (prev) => {
        if (!prev?.pages?.length) return prev;
        let changed = false;
        const pages = prev.pages.map((page) =>
          page.map((o) => {
            if (o.id !== enriched.id) return o;
            changed = true;
            return enriched;
          }),
        );
        return changed ? { ...prev, pages } : prev;
      });
      queryClient.setQueryData(queryKeys.orders.detail(enriched.id), enriched);
    },
    [queryClient],
  );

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
  const selectionResetDone = useRef(false);
  /** Evita que FlatList dispare página 2 al pintar una lista corta (antes: 5+3). */
  const allowFetchMoreRef = useRef(false);

  // Síncrono en el primer render: Fast Refresh / degradación previa puede dejar
  // selectionLevel sin subOrders (sin PINs multi-seller) hasta matar la app.
  if (!selectionResetDone.current) {
    selectionResetDone.current = true;
    resetOrderSelectionLevels();
    diag('orders', 'OrdersScreen.resetSelectionLevels');
  }

  useEffect(() => {
    if (!loggedIn || !auth.emailVerified) return;
    allowFetchMoreRef.current = false;
    // reset (no invalidate): invalidate refetchaba todas las páginas cacheadas → >1ª página.
    void queryClient.resetQueries({ queryKey: queryKeys.orders.list() });
    // Solo al montar la pantalla de pedidos.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
          showMessageToast(
            t(resumed.paid ? 'order_already_paid' : 'order_pay_expired'),
            resumed.paid ? 'success' : 'info',
          );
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
      showMessageToast(t('order_cancel_ok'), 'success');
      void invalidateOrders();
    } catch (err) {
      logError(err, 'orders.cancel');
      showMessageToast(userErrorMessage(err, 'order_cancel_failed'), 'error');
    } finally {
      setCancelBusy(false);
    }
  }, [cancelBusy, invalidateOrders]);

  const confirmCancelFromList = useCallback(() => {
    if (!cancelTarget) return;
    const trimmed = cancelReason.trim();
    if (!trimmed) {
      showMessageToast(t('order_action_reason_required'), 'info');
      return;
    }
    // cancelOrder exige String!; fallback i18n por si el trim quedara vacío.
    const confirmedReason = trimmed || t('order_cancel_reason_default');
    const order = cancelTarget;
    setCancelTarget(null);
    showConfirmDialog({
      title: t('order_cancel_confirm_title'),
      message: t('order_cancel_confirm_body'),
      confirmLabel: t('order_cancel_confirm_action'),
      destructive: true,
      testID: 'order-cancel-confirm',
      onConfirm: () => void submitCancelFromList(order, confirmedReason),
    });
  }, [cancelTarget, cancelReason, submitCancelFromList]);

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
      <OrderListCardSkeleton
        count={ORDERS_FIRST_PAGE_SIZE}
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
        onScroll={hideOnScroll.onScroll}
        scrollEventThrottle={hideOnScroll.scrollEventThrottle}
        // Android: SVG/QR dentro de celdas a menudo no se pinta con clipping activo.
        removeClippedSubviews={false}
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
        onScrollBeginDrag={() => {
          allowFetchMoreRef.current = true;
        }}
        onEndReached={() => {
          if (
            allowFetchMoreRef.current &&
            ordersQuery.hasNextPage &&
            !ordersQuery.isFetching &&
            !ordersQuery.isError
          ) {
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
          <OrderListCard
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
            onOrderEnriched={patchEnrichedOrderInCache}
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
        onNavigate={onNavigate}
        initialOrder={seed}
        embeddedInTabs={embeddedInTabs}
      />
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
      <View style={styles.pageIntro} testID="orders-page-intro">
        <Text style={styles.pageTitle}>{t('orders_title')}</Text>
        <Text style={styles.pageSubtitle}>{t('orders_subtitle')}</Text>
      </View>
      {body}

      <ListCancelModal
        visible={cancelTarget !== null}
        value={cancelReason}
        onChange={setCancelReason}
        onClose={() => setCancelTarget(null)}
        onConfirm={confirmCancelFromList}
        busy={cancelBusy}
      />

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
          diag('cart', 'expired refetch', { expiresAt: cart?.expiresAt ?? null, source: 'orders' });
          void refetchCart();
        }}
        onUpdateQty={(id, qty) => {
          void updateMutation.mutateAsync({ cartItemId: id, quantity: qty }).catch((err) => {
            if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
              openHumanPass();
              return;
            }
            logError(err, 'orders.updateCartItem');
            showMessageToast(userErrorMessage(err, 'cart_update_failed'), 'error');
            void refetchCart();
          });
        }}
        onRemove={(id) => {
          void removeMutation.mutateAsync(id).catch((err) => {
            logError(err, 'orders.removeFromCart');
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

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.background },
    pageIntro: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.md,
      paddingBottom: spacing.sm,
    },
    pageTitle: {
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.foreground,
    },
    pageSubtitle: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.mutedForeground,
      marginTop: 4,
    },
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
    listContent: { paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.lg, flexGrow: 1 },
    rowTitle: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.foreground,
      flexShrink: 1,
      letterSpacing: -0.2,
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
