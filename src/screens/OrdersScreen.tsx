/**
 * «Mis pedidos»: listado `myOrders`. El detalle vive en `OrderDetailScreen` (P8).
 * Pedidos Transfermóvil huérfanos (solo orderNumber local) se retoman aquí con pay-session.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  canResumeTransfermovilPayment,
  isOrderPaid,
  mergeOrderPages,
  type BuyerOrder,
} from '../api/orders';
import {
  clearActiveTmPay,
  hydrateActiveTmPay,
  listRememberedTmOrderNumbers,
  resumeTransfermovilPaySession,
} from '../api/purchase';
import type { ClientPayResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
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
import { colors, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['pedidos'];
  /** Dentro de BuyerTabShell: sin botón atrás. */
  embeddedInTabs?: boolean;
};

export function OrdersScreen({ onNavigate, params, embeddedInTabs }: Props) {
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
        Alert.alert(t('pay_title'), userErrorMessage(err, 'order_resume_failed'));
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
      <View style={styles.center} testID="orders-loading">
        <ActivityIndicator color={colors.primary} />
        <Text style={styles.muted}>{t('orders_loading')}</Text>
      </View>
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
        contentContainerStyle={styles.listContent}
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
            {ordersQuery.isError ? <Text style={styles.stale}>{t('orders_stale')}</Text> : null}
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
            <ActivityIndicator color={colors.primary} style={{ marginVertical: 16 }} />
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
  return (
    <View style={styles.center} testID={props.testID}>
      <Ionicons name={props.icon} size={40} color={colors.mutedForeground} />
      <Text style={[styles.muted, { textAlign: 'center' }]}>{props.text}</Text>
      <Button onPress={props.onAction}>{props.actionLabel}</Button>
    </View>
  );
}

function OrderRow({
  order,
  highlighted,
  onPress,
}: {
  order: BuyerOrder;
  highlighted: boolean;
  onPress: () => void;
}) {
  const pending = canResumeTransfermovilPayment(order);
  const paid = isOrderPaid(order);
  return (
    <Pressable
      style={({ pressed }) => [styles.row, highlighted && styles.rowHighlight, pressed && { opacity: 0.85 }]}
      onPress={onPress}
      accessibilityRole="button"
      testID={`order-row-${order.orderNumber}`}
    >
      <View style={styles.rowTop}>
        <Text style={styles.rowTitle}>{t('order_number', { order: order.orderNumber })}</Text>
        {order.total !== null ? <Text style={styles.rowTotal}>{formatMoney(order.total)}</Text> : null}
      </View>
      {order.createdAt ? <Text style={styles.muted}>{formatDateTime(order.createdAt)}</Text> : null}
      <View style={styles.badges}>
        <Badge text={orderStatusLabel(order.status)} tone="neutral" />
        <Badge
          text={pending ? t('orders_pending_badge') : paymentStatusLabel(order.paymentStatus)}
          tone={paid ? 'success' : pending ? 'warning' : 'neutral'}
        />
      </View>
    </Pressable>
  );
}

function Badge({ text, tone }: { text: string; tone: 'neutral' | 'success' | 'warning' }) {
  return (
    <View
      style={[
        styles.badge,
        tone === 'success' && styles.badgeSuccess,
        tone === 'warning' && styles.badgeWarning,
      ]}
    >
      <Text
        style={[
          styles.badgeText,
          tone === 'success' && { color: '#166534' },
          tone === 'warning' && { color: '#92400E' },
        ]}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
    color: '#92400E',
    backgroundColor: '#FEF3C7',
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
  badgeSuccess: { backgroundColor: '#DCFCE7' },
  badgeWarning: { backgroundColor: '#FEF3C7' },
  badgeText: { fontFamily: fonts.medium, fontSize: 11, color: colors.foreground },
});
