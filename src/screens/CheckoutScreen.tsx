/**
 * Checkout buyer (paridad web Maytech): carrito + dirección + método de pago + CTA.
 * Navegación: pantalla completa (no Expo Router; el app usa AppNavigator).
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { normalizeCubanMobilePhone } from '../api/addressValidation';
import { checkoutLaberinto } from '../api/checkoutRest';
import { ApiError } from '../api/errors';
import {
  clearUncertainTransfermovilPay,
  createOrder,
  getPendingTmResumeOrder,
  getUncertainTransfermovilPay,
  payTransfermovil,
  resumeTransfermovilPaySession,
  setPendingTmResumeOrder,
} from '../api/purchase';
import {
  cartHasPaymentSellers,
  resolveMediaUrl,
  type BuyerAddress,
  type CartShop,
  type CartShopItem,
} from '../api/shop';
import type { ClientPayResponse } from '../api/types';
import { AddressFormModal } from '../components/shop/AddressFormModal';
import { HumanPassRenewModal } from '../components/shop/HumanPassRenewModal';
import { TransfermovilPayModal } from '../components/shop/TransfermovilPayModal';
import { Button } from '../components/ui/Button';
import { Input } from '../components/ui/Input';
import { MediaImage } from '../components/ui/MediaImage';
import { formatMoney, t, userErrorMessage } from '../i18n';
import {
  availableDeliveryOptions,
  buildItemDeliveryMethods,
  defaultDeliveryOption,
  type CheckoutDeliveryUi,
  type DeliveryChoice,
} from '../lib/checkout/delivery';
import {
  paymentMethodToCreateOrderEnum,
  resolveAvailablePaymentMethods,
  type CheckoutPaymentUi,
} from '../lib/checkout/paymentMethods';
import {
  checkoutLineShippingSuffix,
  checkoutTotalsShippingValue,
} from '../lib/checkout/shippingDisplay';
import { computeCheckoutTotals } from '../lib/checkout/totals';
import { showConfirmDialog, showMessageToast } from '../lib/feedback';
import type { NavigateFn } from '../navigation/types';
import {
  useCheckoutCartQuery,
  useMyAddressesQuery,
  useMyCartShopQuery,
  useRemoveFromCartMutation,
  useUpdateCartItemMutation,
} from '../query/shopQueries';
import { logError } from '../telemetry/logger';
import { type ColorTokens, radius } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
};

type DeliveryState = Record<string, { method: CheckoutDeliveryUi; branchId?: string | null }>;

function lineUnitPrice(line: CartShopItem): number {
  return line.price ?? line.product.price;
}

function groupBySeller(items: CartShopItem[]): { key: string; title: string; items: CartShopItem[] }[] {
  const map = new Map<string, { title: string; items: CartShopItem[] }>();
  for (const line of items) {
    const seller = line.product.seller;
    const key = seller?.id ?? '_unknown';
    const title = seller?.businessName || seller?.name || t('checkout_store_fallback');
    const g = map.get(key) ?? { title, items: [] };
    g.items.push(line);
    map.set(key, g);
  }
  return [...map.entries()].map(([key, g]) => ({ key, title: g.title, items: g.items }));
}

function paymentLabel(id: CheckoutPaymentUi): string {
  switch (id) {
    case 'efectivo':
      return t('checkout_pay_efectivo');
    case 'zelle':
      return t('checkout_pay_zelle');
    case 'cash':
      return t('checkout_pay_cash');
    case 'transfermovil':
      return t('method_transfermovil');
    case 'laberinto':
      return t('checkout_pay_laberinto');
    default:
      return id;
  }
}

function paymentHint(id: CheckoutPaymentUi): string {
  switch (id) {
    case 'efectivo':
      return t('checkout_pay_efectivo_hint');
    case 'zelle':
      return t('checkout_pay_zelle_hint');
    case 'cash':
      return t('checkout_pay_cash_hint');
    case 'transfermovil':
      return t('checkout_pay_tm_hint');
    case 'laberinto':
      return t('checkout_pay_laberinto_hint');
    default:
      return '';
  }
}

function paymentIcon(id: CheckoutPaymentUi): keyof typeof Ionicons.glyphMap {
  switch (id) {
    case 'efectivo':
    case 'cash':
      return 'wallet-outline';
    case 'zelle':
      return 'card-outline';
    case 'transfermovil':
      return 'phone-portrait-outline';
    case 'laberinto':
      return 'globe-outline';
    default:
      return 'cash-outline';
  }
}

export function CheckoutScreen({ onNavigate }: Props) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const qtyIconColor = isDark ? colors.foreground : colors.mutedForeground;

  const cartQuery = useCheckoutCartQuery(true);
  const shopCartQuery = useMyCartShopQuery(true);
  const addressesQuery = useMyAddressesQuery(true);
  const updateMutation = useUpdateCartItemMutation();
  const removeMutation = useRemoveFromCartMutation();

  // Preferir carrito con seller/flags de pago; lean sin seller deja checkout sin métodos.
  const cart = (() => {
    const checkout = cartQuery.data;
    const shop = shopCartQuery.data;
    const pick = (a: CartShop | null | undefined, b: CartShop | null | undefined) => {
      const aOk = a && a.items.length > 0;
      const bOk = b && b.items.length > 0;
      if (aOk && bOk) {
        const aSell = cartHasPaymentSellers(a);
        const bSell = cartHasPaymentSellers(b);
        if (aSell && !bSell) return a;
        if (bSell && !aSell) return b;
        return a;
      }
      if (aOk) return a;
      if (bOk) return b;
      return a ?? b ?? null;
    };
    return pick(checkout, shop);
  })();
  const items = cart?.items ?? [];
  const addresses = addressesQuery.data ?? [];

  const [deliveryByProduct, setDeliveryByProduct] = useState<DeliveryState>({});
  const [addressId, setAddressId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<CheckoutPaymentUi | null>(null);
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [resumeOrderNumber, setResumeOrderNumber] = useState<string | null>(null);
  const [payUncertain, setPayUncertain] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BuyerAddress | null>(null);
  const [tmPay, setTmPay] = useState<ClientPayResponse | null>(null);
  const [tmOpen, setTmOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);

  // Inicializar entrega por producto.
  useEffect(() => {
    setDeliveryByProduct((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const line of items) {
        const pid = line.product.id;
        if (!next[pid]) {
          next[pid] = { method: defaultDeliveryOption(line.product.deliveryOptions) };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  const defaultAddress = useMemo(
    () => addresses.find((a) => a.isDefault) ?? addresses[0] ?? null,
    [addresses],
  );

  useEffect(() => {
    if (defaultAddress) {
      setAddressId((prev) => prev ?? defaultAddress.id);
      if (defaultAddress.phone && !phone) setPhone(String(defaultAddress.phone));
    }
  }, [defaultAddress, phone]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const pending = getUncertainTransfermovilPay();
      if (cancelled) return;
      setPayUncertain(Boolean(pending));
      const storedResume =
        pending?.resumeOrderNumber ?? (await getPendingTmResumeOrder().catch(() => null));
      if (cancelled) return;
      if (storedResume) setResumeOrderNumber(storedResume);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const deliveryChoices: DeliveryChoice[] = useMemo(
    () =>
      items.map((line) => {
        const d = deliveryByProduct[line.product.id];
        return {
          productId: line.product.id,
          deliveryMethod: d?.method ?? defaultDeliveryOption(line.product.deliveryOptions),
          branchId: d?.branchId,
        };
      }),
    [items, deliveryByProduct],
  );

  const paymentLines = useMemo(
    () =>
      items.map((line) => {
        const d = deliveryByProduct[line.product.id];
        const method = d?.method ?? defaultDeliveryOption(line.product.deliveryOptions);
        const seller = line.product.seller;
        const branch =
          method === 'PICKUP' && d?.branchId
            ? seller?.branches.find((b) => b.id === d.branchId) ?? null
            : null;
        return { seller, branch, deliveryMethod: method };
      }),
    [items, deliveryByProduct],
  );

  const availablePayments = useMemo(
    () => resolveAvailablePaymentMethods(paymentLines),
    [paymentLines],
  );

  useEffect(() => {
    if (!paymentMethod || !availablePayments.includes(paymentMethod)) {
      setPaymentMethod(availablePayments[0] ?? null);
    }
  }, [availablePayments, paymentMethod]);

  const totals = useMemo(() => {
    const lines = items.map((line) => {
      const d = deliveryByProduct[line.product.id];
      const shippingPrice =
        line.product.freeShipping === true
          ? 0
          : line.product.shippingPrice;
      return {
        quantity: line.quantity,
        unitPrice: lineUnitPrice(line),
        shippingPrice,
        deliveryMethod: d?.method ?? defaultDeliveryOption(line.product.deliveryOptions),
      };
    });
    return computeCheckoutTotals(lines, {
      tax: cart?.tax,
      shippingOverride: cart?.shippingCost,
      totalOverride: cart?.total,
    });
  }, [items, deliveryByProduct, cart?.tax, cart?.shippingCost, cart?.total]);

  const groups = useMemo(() => groupBySeller(items), [items]);

  const openCreateAddress = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEditAddress = (addr: BuyerAddress) => {
    setEditing(addr);
    setFormOpen(true);
  };

  const confirmRemove = (id: string) => {
    showConfirmDialog({
      title: t('cart_remove_confirm_title'),
      message: t('cart_remove_confirm_body'),
      confirmLabel: t('cart_remove'),
      destructive: true,
      testID: 'checkout-cart-remove-confirm',
      onConfirm: () => {
        void removeMutation.mutateAsync(id).catch((err) => {
          showMessageToast(userErrorMessage(err, 'cart_remove_failed'), 'error');
        });
      },
    });
  };

  const setDelivery = (productId: string, method: CheckoutDeliveryUi) => {
    setDeliveryByProduct((prev) => {
      const seller = items.find((i) => i.product.id === productId)?.product.seller;
      const defaultBranch =
        method === 'PICKUP'
          ? seller?.branches.find((b) => b.isDefault && b.pickupEnabled !== false)?.id ??
            seller?.branches.find((b) => b.pickupEnabled !== false)?.id ??
            null
          : null;
      return {
        ...prev,
        [productId]: { method, branchId: defaultBranch },
      };
    });
  };

  const setBranch = (productId: string, branchId: string) => {
    setDeliveryByProduct((prev) => ({
      ...prev,
      [productId]: {
        method: prev[productId]?.method ?? 'PICKUP',
        branchId,
      },
    }));
  };

  const continueShopping = () => onNavigate('shop');

  const goToOrders = useCallback(
    (orderNumber?: string | null, orderId?: string | null) => {
      onNavigate('pedidos', {
        highlightOrderNumber: orderNumber ?? undefined,
        orderId: orderId ?? undefined,
      });
    },
    [onNavigate],
  );

  const openHumanPass = () => setRenewOpen(true);

  const resumeFromSession = async (orderNumber: string) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    try {
      const resumed = await resumeTransfermovilPaySession(orderNumber);
      setPayUncertain(false);
      if (resumed.paid) {
        setResumeOrderNumber(null);
        showMessageToast(t('checkout_already_paid', { order: orderNumber }), 'success');
        goToOrders(orderNumber);
        return;
      }
      if (resumed.expired) {
        setResumeOrderNumber(null);
        showMessageToast(t('checkout_session_expired', { order: orderNumber }), 'info');
        return;
      }
      setResumeOrderNumber(null);
      setTmPay(resumed.pay);
      setTmOpen(true);
    } catch (err) {
      logError(err, 'checkout.resumePaySession');
      showMessageToast(t('checkout_resume_failed'), 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const submitPresencial = async (method: 'EFECTIVO' | 'ZELLE' | 'CASH') => {
    if (!addressId) {
      showMessageToast(t('checkout_address_required'), 'info');
      return;
    }
    const order = await createOrder({
      shippingAddressId: addressId,
      paymentMethod: method,
      itemDeliveryMethods: buildItemDeliveryMethods(deliveryChoices),
    });
    const orderNumber =
      typeof order.orderNumber === 'string' ? order.orderNumber : undefined;
    const orderId = typeof order.id === 'string' ? order.id : undefined;
    showConfirmDialog({
      title: t('checkout_success_title'),
      message: t('checkout_success_body'),
      confirmLabel: t('orders_open'),
      cancelLabel: null,
      testID: 'checkout-success',
      onConfirm: () => goToOrders(orderNumber, orderId),
    });
    void cartQuery.refetch();
  };

  const submitTransfermovil = async (confirmAfterUncertain = false) => {
    if (!addressId) {
      showMessageToast(t('checkout_address_required'), 'info');
      return;
    }
    const normalizedPhone = normalizeCubanMobilePhone(phone);
    if (!normalizedPhone) {
      showMessageToast(t('checkout_phone_invalid'), 'info');
      return;
    }
    const pay = await payTransfermovil(
      {
        phone: normalizedPhone,
        shippingAddressId: addressId,
        itemDeliveryMethods: buildItemDeliveryMethods(deliveryChoices),
        resumeOrderNumber,
      },
      { confirmAfterUncertain },
    );
    setResumeOrderNumber(null);
    setPayUncertain(false);
    void setPendingTmResumeOrder(null);
    setTmPay(pay);
    setTmOpen(true);
    void cartQuery.refetch();
  };

  const submitLaberinto = async () => {
    if (!addressId) {
      showMessageToast(t('checkout_address_required'), 'info');
      return;
    }
    const res = await checkoutLaberinto({
      shippingAddressId: addressId,
      itemDeliveryMethods: buildItemDeliveryMethods(deliveryChoices),
    });
    if (res.paymentUrl) {
      await WebBrowser.openBrowserAsync(res.paymentUrl);
    }
    showConfirmDialog({
      title: t('checkout_laberinto_opened_title'),
      message: t('checkout_laberinto_opened_body'),
      confirmLabel: t('orders_open'),
      cancelLabel: null,
      testID: 'checkout-laberinto-opened',
      onConfirm: () => goToOrders(undefined, res.orderId),
    });
    void cartQuery.refetch();
  };

  const submit = async (confirmAfterUncertain = false) => {
    if (inFlight.current || items.length === 0 || !paymentMethod) return;
    inFlight.current = true;
    setBusy(true);
    try {
      if (paymentMethod === 'transfermovil') {
        await submitTransfermovil(confirmAfterUncertain);
        return;
      }
      if (paymentMethod === 'laberinto') {
        await submitLaberinto();
        return;
      }
      const enumMethod = paymentMethodToCreateOrderEnum(paymentMethod);
      if (!enumMethod) {
        showMessageToast(t('checkout_pay_unavailable'), 'info');
        return;
      }
      await submitPresencial(enumMethod);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PAY_OUTCOME_UNKNOWN') {
        setPayUncertain(true);
        const orderNumber = err.orderNumber ?? null;
        if (orderNumber) setResumeOrderNumber(orderNumber);
        showConfirmDialog({
          title: t('pay_uncertain_title'),
          message: orderNumber
            ? t('pay_uncertain_with_order', { order: orderNumber })
            : t('pay_uncertain_no_order'),
          confirmLabel: t('orders_open'),
          cancelLabel: t('common_close'),
          testID: 'checkout-pay-uncertain',
          onConfirm: () => goToOrders(orderNumber),
        });
        return;
      }
      if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
        openHumanPass();
        return;
      }
      if (err instanceof ApiError && err.code === 'TM_REGISTER_PENDING' && err.orderNumber) {
        setResumeOrderNumber(err.orderNumber);
        void setPendingTmResumeOrder(err.orderNumber);
        showMessageToast(t('tm_register_pending'), 'info');
        return;
      }
      if (err instanceof ApiError && err.code === 'CLIENT_OUT_OF_SYNC') {
        showConfirmDialog({
          title: t('shop_out_of_sync_title'),
          message: t('checkout_out_of_sync_confirm'),
          confirmLabel: t('common_retry'),
          testID: 'checkout-out-of-sync',
          onConfirm: () => void submit(confirmAfterUncertain),
        });
        return;
      }
      logError(err, 'checkout.submit');
      showMessageToast(userErrorMessage(err, 'pay_start_failed'), 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const cartBusy = updateMutation.isPending || removeMutation.isPending;

  // No pintar formulario a medias: esperar carrito real (flags) + direcciones, o error definitivo.
  // placeholderData de myCart no cuenta como listo (sin seller/flags → métodos vacíos).
  const cartBootLoading =
    (!cartQuery.isError && (cartQuery.isPending || cartQuery.isPlaceholderData)) ||
    (cartQuery.isError && shopCartQuery.isPending && !shopCartQuery.data);
  const addressesBootLoading = addressesQuery.isPending && !addressesQuery.isError;
  const checkoutBootLoading = cartBootLoading || addressesBootLoading;

  const retryCheckoutBootstrap = () => {
    void cartQuery.refetch();
    void shopCartQuery.refetch();
    void addressesQuery.refetch();
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Pressable onPress={continueShopping} hitSlop={10} accessibilityLabel={t('common_back')}>
            <Ionicons name="arrow-back" size={22} color={colors.foreground} />
          </Pressable>
          <Text style={styles.headerTitle}>{t('checkout_page_title')}</Text>
          <Pressable
            onPress={continueShopping}
            style={styles.continueBtn}
            accessibilityLabel={t('checkout_continue_shopping')}
          >
            <Ionicons name="cube-outline" size={16} color={colors.accentForeground} />
            <Text style={styles.continueText} numberOfLines={1}>
              {t('checkout_continue_shopping')}
            </Text>
          </Pressable>
        </View>

        {checkoutBootLoading ? (
          <View style={styles.centered} testID="checkout-loading">
            <ActivityIndicator color={colors.accent} />
            <Text style={styles.empty}>{t('checkout_loading')}</Text>
          </View>
        ) : addressesQuery.isError ? (
          <View style={styles.centered} testID="checkout-addresses-error">
            <Text style={styles.empty}>
              {userErrorMessage(addressesQuery.error, 'address_load_failed')}
            </Text>
            <Button variant="accent" onPress={retryCheckoutBootstrap}>
              {t('common_retry')}
            </Button>
            <Button variant="ghost" onPress={continueShopping}>
              {t('checkout_continue_shopping')}
            </Button>
          </View>
        ) : items.length === 0 && (cartQuery.isError || shopCartQuery.isError) ? (
          <View style={styles.centered}>
            <Text style={styles.empty}>
              {userErrorMessage(cartQuery.error ?? shopCartQuery.error, 'cart_load_failed')}
            </Text>
            <Button variant="accent" onPress={retryCheckoutBootstrap}>
              {t('common_retry')}
            </Button>
            <Button variant="ghost" onPress={continueShopping}>
              {t('checkout_continue_shopping')}
            </Button>
          </View>
        ) : items.length === 0 ? (
          <View style={styles.centered}>
            <Text style={styles.empty}>{t('cart_empty')}</Text>
            <Button variant="accent" onPress={continueShopping}>
              {t('checkout_continue_shopping')}
            </Button>
          </View>
        ) : (
          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            testID="checkout-scroll"
          >
            <Text style={styles.sectionTitle}>
              <Ionicons name="cart-outline" size={16} color={colors.foreground} />{' '}
              {t('checkout_in_cart')}
            </Text>

            {groups.map((g) => (
              <View key={g.key} style={styles.storeBlock}>
                <View style={styles.storeHeader}>
                  <Ionicons name="storefront-outline" size={16} color={colors.mutedForeground} />
                  <Text style={styles.storeName}>{g.title}</Text>
                </View>
                {g.items.map((line) => {
                  const pid = line.product.id;
                  const d = deliveryByProduct[pid];
                  const method = d?.method ?? defaultDeliveryOption(line.product.deliveryOptions);
                  const opts = availableDeliveryOptions(line.product.deliveryOptions);
                  const imageUri = resolveMediaUrl(line.product.images[0]);
                  const shipSuffix =
                    method === 'SHIPPING'
                      ? checkoutLineShippingSuffix({
                          shippingPrice: line.product.shippingPrice,
                          freeShipping: line.product.freeShipping,
                        })
                      : '';
                  const branches =
                    line.product.seller?.branches.filter((b) => b.pickupEnabled !== false) ?? [];
                  return (
                    <View key={line.id} style={styles.lineCard} testID={`checkout-line-${line.id}`}>
                      <MediaImage
                        uri={imageUri}
                        placeholder={require('../../assets/brand/placeholder2.webp')}
                        thumbnail
                        style={styles.thumb}
                      />
                      <View style={styles.lineBody}>
                        <Text style={styles.lineTitle} numberOfLines={2}>
                          {line.product.title}
                        </Text>
                        <Text style={styles.linePrice}>
                          {formatMoney(lineUnitPrice(line))}
                          {shipSuffix}
                        </Text>
                        <View style={styles.qtyRow}>
                          <View style={styles.qtyControls}>
                            <Pressable
                              style={styles.qtyBtn}
                              disabled={cartBusy}
                              onPress={() => {
                                if (line.quantity <= 1) {
                                  confirmRemove(line.id);
                                  return;
                                }
                                void updateMutation
                                  .mutateAsync({ cartItemId: line.id, quantity: line.quantity - 1 })
                                  .catch((err) => {
                                    if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
                                      openHumanPass();
                                      return;
                                    }
                                    showMessageToast(
                                      userErrorMessage(err, 'cart_update_failed'),
                                      'error',
                                    );
                                  });
                              }}
                            >
                              <Ionicons name="remove" size={16} color={qtyIconColor} />
                            </Pressable>
                            <Text style={styles.qty}>{line.quantity}</Text>
                            <Pressable
                              style={styles.qtyBtn}
                              disabled={cartBusy}
                              onPress={() => {
                                void updateMutation
                                  .mutateAsync({ cartItemId: line.id, quantity: line.quantity + 1 })
                                  .catch((err) => {
                                    if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
                                      openHumanPass();
                                      return;
                                    }
                                    showMessageToast(
                                      userErrorMessage(err, 'cart_update_failed'),
                                      'error',
                                    );
                                  });
                              }}
                            >
                              <Ionicons name="add" size={16} color={qtyIconColor} />
                            </Pressable>
                          </View>
                          <Pressable
                            onPress={() => confirmRemove(line.id)}
                            disabled={cartBusy}
                            style={{ marginLeft: 'auto' }}
                            hitSlop={8}
                          >
                            <Ionicons name="trash-outline" size={18} color={colors.destructive} />
                          </Pressable>
                        </View>
                        <Text style={styles.deliveryLabel}>{t('checkout_delivery_label')}</Text>
                        <View style={styles.segment}>
                          {opts.map((opt) => {
                            const active = method === opt;
                            return (
                              <Pressable
                                key={opt}
                                style={[styles.segmentItem, active && styles.segmentActive]}
                                onPress={() => setDelivery(pid, opt)}
                              >
                                <Text
                                  style={[styles.segmentText, active && styles.segmentTextActive]}
                                >
                                  {opt === 'SHIPPING'
                                    ? t('checkout_delivery_shipping')
                                    : t('checkout_delivery_pickup')}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </View>
                        {method === 'PICKUP' && branches.length > 0 ? (
                          <View style={styles.branchList}>
                            {branches.map((b) => {
                              const active = d?.branchId === b.id;
                              return (
                                <Pressable
                                  key={b.id}
                                  style={[styles.branchChip, active && styles.branchChipActive]}
                                  onPress={() => setBranch(pid, b.id)}
                                >
                                  <Text
                                    style={[
                                      styles.branchChipText,
                                      active && styles.branchChipTextActive,
                                    ]}
                                    numberOfLines={1}
                                  >
                                    {b.name}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}

            <View style={styles.totalsBox}>
              <View style={styles.totalRow}>
                <Text style={styles.muted}>{t('checkout_subtotal')}</Text>
                <Text style={styles.muted}>{formatMoney(totals.subtotal)}</Text>
              </View>
              <View style={styles.totalRow}>
                <Text style={styles.muted}>{t('checkout_shipping_label')}</Text>
                <Text style={styles.muted} testID="checkout-shipping-total">
                  {checkoutTotalsShippingValue(
                    totals.shipping,
                    items.some((line) => {
                      const d = deliveryByProduct[line.product.id];
                      const method =
                        d?.method ?? defaultDeliveryOption(line.product.deliveryOptions);
                      return method === 'SHIPPING';
                    }),
                  )}
                </Text>
              </View>
              <View style={styles.totalRow}>
                <Text style={styles.muted}>{t('checkout_tax')}</Text>
                <Text style={styles.muted}>{formatMoney(totals.tax)}</Text>
              </View>
              <View style={[styles.totalRow, { marginTop: 6 }]}>
                <Text style={styles.totalLabel}>{t('cart_total')}</Text>
                <Text style={styles.totalValue}>{formatMoney(totals.total)}</Text>
              </View>
            </View>

            <Text style={styles.secureTitle}>{t('checkout_secure_payment')}</Text>

            <Text style={styles.sectionEyebrow}>{t('checkout_shipping_address')}</Text>
            <View style={styles.addrHeader}>
              <View />
              <Pressable onPress={openCreateAddress} style={styles.addBtn}>
                <Ionicons name="add-circle-outline" size={18} color={colors.accent} />
                <Text style={styles.addBtnText}>{t('checkout_add_address_new')}</Text>
              </Pressable>
            </View>

            {addresses.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.hint}>{t('checkout_no_addresses')}</Text>
                <Button variant="outline" onPress={openCreateAddress}>
                  {t('checkout_add_address')}
                </Button>
              </View>
            ) : (
              addresses.map((a) => {
                const active = a.id === addressId;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => setAddressId(a.id)}
                    style={[styles.addr, active && styles.addrActive]}
                    testID={`checkout-address-${a.id}`}
                  >
                    <View style={styles.radio}>
                      <View style={[styles.radioOuter, active && styles.radioOuterOn]}>
                        {active ? <View style={styles.radioInner} /> : null}
                      </View>
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.addrTitle}>
                        {a.label || a.fullName || t('address_label')}
                        {a.isDefault ? ` · ${t('checkout_default_address')}` : ''}
                      </Text>
                      {a.fullName ? <Text style={styles.addrLine}>{a.fullName}</Text> : null}
                      {a.identityDocumentNumber ? (
                        <Text style={styles.addrLine}>{a.identityDocumentNumber}</Text>
                      ) : null}
                      <Text style={styles.addrLine}>
                        {[a.line1, a.municipality, a.province].filter(Boolean).join(', ')}
                      </Text>
                      {a.phone ? <Text style={styles.addrLine}>{a.phone}</Text> : null}
                    </View>
                    <Pressable onPress={() => openEditAddress(a)} hitSlop={8}>
                      <Ionicons name="create-outline" size={18} color={colors.mutedForeground} />
                    </Pressable>
                  </Pressable>
                );
              })
            )}

            <Text style={[styles.sectionEyebrow, { marginTop: spacing.lg }]}>
              {t('checkout_payment_method')}
            </Text>
            {availablePayments.length === 0 ? (
              <View style={styles.emptyBox} testID="checkout-no-payments">
                <Text style={styles.hint}>{t('checkout_no_payment_methods')}</Text>
              </View>
            ) : (
              <View style={styles.payGrid}>
                {availablePayments.map((id) => {
                  const active = paymentMethod === id;
                  return (
                    <Pressable
                      key={id}
                      style={[styles.payCard, active && styles.payCardActive]}
                      onPress={() => setPaymentMethod(id)}
                      testID={`checkout-pay-${id}`}
                    >
                      <Ionicons
                        name={paymentIcon(id)}
                        size={22}
                        color={active ? colors.accent : colors.foreground}
                      />
                      <Text style={styles.payTitle}>{paymentLabel(id)}</Text>
                      <Text style={styles.payHint}>{paymentHint(id)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {paymentMethod === 'transfermovil' ? (
              <View style={{ gap: 8, marginTop: 8 }}>
                <Text style={styles.deliveryLabel}>{t('checkout_phone')}</Text>
                <Input
                  value={phone}
                  onChangeText={setPhone}
                  keyboardType="phone-pad"
                  placeholder="5xxxxxxx"
                  maxLength={16}
                  testID="checkout-phone"
                />
              </View>
            ) : null}

            {resumeOrderNumber && !payUncertain ? (
              <Text style={styles.resume}>
                {t('checkout_resuming', { order: resumeOrderNumber })}
              </Text>
            ) : null}

            {payUncertain ? (
              <View style={styles.uncertainBox} testID="checkout-pay-uncertain">
                <Text style={styles.resume}>{t('pay_uncertain_box')}</Text>
                {resumeOrderNumber ? (
                  <Button onPress={() => void resumeFromSession(resumeOrderNumber)} loading={busy}>
                    {t('pay_resume_order', { order: resumeOrderNumber })}
                  </Button>
                ) : null}
                <Button variant="accent" disabled={busy} onPress={() => goToOrders(resumeOrderNumber)}>
                  {t('orders_open')}
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onPress={() =>
                    showConfirmDialog({
                      title: t('pay_again_title'),
                      message: t('pay_again_confirm'),
                      confirmLabel: t('pay_again_title'),
                      destructive: true,
                      testID: 'checkout-pay-again',
                      onConfirm: () => void submit(true),
                    })
                  }
                >
                  {t('pay_again_button')}
                </Button>
                <Pressable
                  onPress={() => {
                    clearUncertainTransfermovilPay();
                    setPayUncertain(false);
                  }}
                  hitSlop={8}
                >
                  <Text style={styles.actionLink}>{t('pay_checked_close')}</Text>
                </Pressable>
              </View>
            ) : (
              <Button
                variant="accent"
                onPress={() => void submit()}
                loading={busy}
                disabled={!paymentMethod || addresses.length === 0}
                testID="checkout-confirm"
                style={{ marginTop: spacing.md }}
              >
                {t('checkout_confirm_pay')}
              </Button>
            )}
          </ScrollView>
        )}
      </KeyboardAvoidingView>

      <AddressFormModal
        visible={formOpen}
        initial={editing}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={(id) => {
          setAddressId(id);
          void addressesQuery.refetch();
        }}
      />

      <TransfermovilPayModal
        visible={tmOpen}
        pay={tmPay}
        onClose={() => {
          setTmOpen(false);
          setTmPay(null);
        }}
        onPaid={() => {
          setTmOpen(false);
          setTmPay(null);
          goToOrders(tmPay?.orderNumber);
        }}
      />

      <HumanPassRenewModal
        visible={renewOpen}
        onClose={() => setRenewOpen(false)}
        onRenewed={() => setRenewOpen(false)}
      />
    </SafeAreaView>
  );
}

function createStyles(colors: ColorTokens, isDark: boolean) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.background },
    flex: { flex: 1 },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerTitle: {
      flex: 1,
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.foreground,
    },
    continueBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: colors.accent,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRadius: radius.md,
      maxWidth: 160,
    },
    continueText: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      color: colors.accentForeground,
    },
    body: { padding: spacing.md, gap: 12, paddingBottom: spacing['3xl'] },
    centered: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 16,
      padding: spacing.xl,
    },
    empty: { fontFamily: fonts.medium, fontSize: 15, color: colors.mutedForeground },
    sectionTitle: {
      fontFamily: fonts.semibold,
      fontSize: 15,
      color: colors.foreground,
      marginBottom: 4,
    },
    secureTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.foreground,
      marginTop: spacing.md,
    },
    sectionEyebrow: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.6,
      color: colors.mutedForeground,
      textTransform: 'uppercase',
      marginTop: spacing.sm,
    },
    storeBlock: { gap: 10 },
    storeHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    storeName: { fontFamily: fonts.semibold, fontSize: 13, color: colors.mutedForeground },
    lineCard: {
      flexDirection: 'row',
      gap: 12,
      padding: 12,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
    },
    thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.muted },
    lineBody: { flex: 1, gap: 6 },
    lineTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground },
    linePrice: { fontFamily: fonts.medium, fontSize: 13, color: colors.accent },
    qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    qtyControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      backgroundColor: isDark ? colors.background : colors.muted,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.full,
      paddingHorizontal: 6,
      paddingVertical: 4,
      overflow: 'hidden',
    },
    qtyBtn: {
      width: 30,
      height: 30,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qty: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
      minWidth: 22,
      textAlign: 'center',
    },
    deliveryLabel: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.mutedForeground,
      marginTop: 4,
    },
    segment: { flexDirection: 'row', gap: 6 },
    segmentItem: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: 'center',
      backgroundColor: colors.background,
    },
    segmentActive: { borderColor: colors.accent, backgroundColor: colors.muted },
    segmentText: { fontFamily: fonts.medium, fontSize: 12, color: colors.mutedForeground },
    segmentTextActive: { color: colors.foreground, fontFamily: fonts.semibold },
    branchList: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    branchChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radius.full,
      borderWidth: 1,
      borderColor: colors.border,
    },
    branchChipActive: { borderColor: colors.accent, backgroundColor: colors.muted },
    branchChipText: { fontFamily: fonts.medium, fontSize: 11, color: colors.mutedForeground },
    branchChipTextActive: { color: colors.foreground },
    totalsBox: {
      marginTop: 4,
      padding: 14,
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      gap: 6,
    },
    totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
    muted: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground },
    totalLabel: { fontFamily: fonts.bold, fontSize: 16, color: colors.foreground },
    totalValue: { fontFamily: fonts.bold, fontSize: 18, color: colors.foreground },
    addrHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    addBtnText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
    emptyBox: { gap: 10 },
    hint: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
    addr: {
      flexDirection: 'row',
      gap: 10,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      padding: 12,
      backgroundColor: colors.card,
      alignItems: 'flex-start',
    },
    addrActive: { borderColor: colors.accent },
    radio: { paddingTop: 2 },
    radioOuter: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: colors.border,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioOuterOn: { borderColor: colors.accent },
    radioInner: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.accent,
    },
    addrTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground },
    addrLine: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
    payGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    payCard: {
      width: '47%',
      flexGrow: 1,
      minWidth: 140,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.lg,
      padding: 14,
      gap: 6,
      backgroundColor: colors.card,
    },
    payCardActive: { borderColor: colors.accent, backgroundColor: colors.muted },
    payTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground },
    payHint: { fontFamily: fonts.regular, fontSize: 11, color: colors.mutedForeground, lineHeight: 15 },
    resume: { fontFamily: fonts.medium, fontSize: 12, color: colors.warning },
    uncertainBox: { gap: 10, marginTop: 8 },
    actionLink: { fontFamily: fonts.medium, fontSize: 12, color: colors.accent, textAlign: 'center' },
  });
}
