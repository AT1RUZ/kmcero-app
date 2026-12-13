import { useTheme } from '../../theme/ThemeProvider';
/**
 * Checkout Transfermóvil: CRUD de direcciones + teléfono + un POST pay (sin reintentos ciegos).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { normalizeCubanMobilePhone } from '../../api/addressValidation';
import { ApiError } from '../../api/errors';
import {
  clearUncertainTransfermovilPay,
  getPendingTmResumeOrder,
  getUncertainTransfermovilPay,
  payTransfermovil,
  resumeTransfermovilPaySession,
  setPendingTmResumeOrder,
} from '../../api/purchase';
import type { BuyerAddress, CartShop } from '../../api/shop';
import type { ClientPayResponse, ItemDeliveryMethod } from '../../api/types';
import {
  useDeleteAddressMutation,
  useMyAddressesQuery,
  useSetDefaultAddressMutation,
} from '../../query/shopQueries';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { formatMoney, t, userErrorMessage } from '../../i18n';
import { showConfirmDialog, showMessageToast } from '../../lib/feedback';
import { logError } from '../../telemetry/logger';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { AddressFormModal } from './AddressFormModal';

type Props = {
  visible: boolean;
  cart: CartShop | null;
  onClose: () => void;
  onHumanPassRequired: () => void;
  onPaySuccess: (pay: ClientPayResponse) => void;
  /** Ir a «Mis pedidos» (p. ej. para comprobar un pago sin respuesta). */
  onOpenOrders: (highlightOrderNumber?: string) => void;
};

function buildDeliveryMethods(cart: CartShop): ItemDeliveryMethod[] {
  // Paridad md §4.2: API usa SHIPPING | PICKUP (catálogo expone DELIVERY).
  return cart.items.map((line) => {
    const opts = line.product.deliveryOptions ?? [];
    const deliveryMethod = opts.includes('DELIVERY')
      ? 'SHIPPING'
      : opts.includes('PICKUP')
        ? 'PICKUP'
        : 'PICKUP';
    return { productId: line.product.id, deliveryMethod };
  });
}

export function CheckoutTmModal({
  visible,
  cart,
  onClose,
  onHumanPassRequired,
  onPaySuccess,
  onOpenOrders,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const addressesQuery = useMyAddressesQuery(visible);
  const deleteMutation = useDeleteAddressMutation();
  const setDefaultMutation = useSetDefaultAddressMutation();

  const [phone, setPhone] = useState('');
  const [addressId, setAddressId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Evita un segundo POST pay por doble toque antes de que `busy` deshabilite el botón. */
  const inFlight = useRef(false);
  const [resumeOrderNumber, setResumeOrderNumber] = useState<string | null>(null);
  /** POST pay previo sin respuesta: el pedido pudo crearse; bloquea un POST nuevo no confirmado. */
  const [payUncertain, setPayUncertain] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<BuyerAddress | null>(null);

  const addresses = addressesQuery.data ?? [];
  const defaultAddress = useMemo(
    () => addresses.find((a) => a.isDefault) ?? addresses[0] ?? null,
    [addresses],
  );

  useEffect(() => {
    if (!visible) return;
    if (defaultAddress) {
      setAddressId((prev) => prev ?? defaultAddress.id);
      if (defaultAddress.phone && !phone) setPhone(String(defaultAddress.phone));
    }
  }, [visible, defaultAddress, phone]);

  useEffect(() => {
    if (!visible) {
      setFormOpen(false);
      setEditing(null);
      // No borrar resumeOrderNumber aquí: tras TM_REGISTER_PENDING debe sobrevivir al cerrar.
      return;
    }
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
  }, [visible]);

  const total =
    cart?.total ??
    cart?.items.reduce((s, l) => s + l.product.price * l.quantity, 0) ??
    0;

  const openCreate = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (addr: BuyerAddress) => {
    setEditing(addr);
    setFormOpen(true);
  };

  const confirmDelete = (addr: BuyerAddress) => {
    showConfirmDialog({
      title: t('address_delete_title'),
      message: t('address_delete_confirm', {
        name: addr.label || addr.fullName || t('address_label'),
      }),
      confirmLabel: t('checkout_delete_address'),
      destructive: true,
      testID: 'checkout-tm-address-delete',
      onConfirm: () => {
        void deleteMutation
          .mutateAsync(addr.id)
          .then(() => {
            if (addressId === addr.id) setAddressId(null);
          })
          .catch((err) => {
            showMessageToast(userErrorMessage(err, 'address_save_failed'), 'error');
          });
      },
    });
  };

  const makeDefault = (addr: BuyerAddress) => {
    void setDefaultMutation.mutateAsync(addr.id).catch((err) => {
      showMessageToast(userErrorMessage(err, 'address_save_failed'), 'error');
    });
  };

  const goToOrders = (orderNumber?: string | null) => {
    onClose();
    onOpenOrders(orderNumber ?? undefined);
  };

  /** Retoma un pedido ya creado vía `pay-session` (GET), sin un POST pay nuevo. */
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
        onClose();
        return;
      }
      if (resumed.expired) {
        setResumeOrderNumber(null);
        showMessageToast(t('checkout_session_expired', { order: orderNumber }), 'info');
        return;
      }
      setResumeOrderNumber(null);
      onPaySuccess(resumed.pay);
      onClose();
    } catch (err) {
      logError(err, 'checkout.resumePaySession');
      showMessageToast(t('checkout_resume_failed'), 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  const submit = async (confirmAfterUncertain = false) => {
    if (inFlight.current || !cart?.items.length) return;
    if (!addressId) {
      showMessageToast(t('checkout_address_required'), 'info');
      return;
    }
    const normalizedPhone = normalizeCubanMobilePhone(phone);
    if (!normalizedPhone) {
      showMessageToast(t('checkout_phone_invalid'), 'info');
      return;
    }

    inFlight.current = true;
    setBusy(true);
    try {
      const pay = await payTransfermovil(
        {
          phone: normalizedPhone,
          shippingAddressId: addressId,
          itemDeliveryMethods: buildDeliveryMethods(cart),
          resumeOrderNumber,
        },
        { confirmAfterUncertain },
      );
      setResumeOrderNumber(null);
      setPayUncertain(false);
      void setPendingTmResumeOrder(null);
      onPaySuccess(pay);
      onClose();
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
          testID: 'checkout-tm-pay-uncertain',
          onConfirm: () => goToOrders(orderNumber),
        });
        return;
      }
      if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
        onHumanPassRequired();
        return;
      }
      if (err instanceof ApiError && err.code === 'TM_REGISTER_PENDING' && err.orderNumber) {
        setResumeOrderNumber(err.orderNumber);
        void setPendingTmResumeOrder(err.orderNumber);
        showMessageToast(t('tm_register_pending'), 'info');
        return;
      }
      if (err instanceof ApiError && err.code === 'CLIENT_OUT_OF_SYNC') {
        // Guía 01: 403 OUT_OF_SYNC por cx/x-cs/x-dp (en principio antes de crear pedido).
        // No auto-reintentamos el POST: pedimos confirmación explícita.
        showConfirmDialog({
          title: t('shop_out_of_sync_title'),
          message: t('checkout_out_of_sync_confirm'),
          confirmLabel: t('common_retry'),
          testID: 'checkout-tm-out-of-sync',
          onConfirm: () => void submit(confirmAfterUncertain),
        });
        return;
      }
      logError(err, 'checkout.pay');
      showMessageToast(userErrorMessage(err, 'pay_start_failed'), 'error');
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
            style={styles.keyboard}
          >
            <View style={styles.sheet}>
              <View style={styles.header}>
                <Text style={styles.title}>{t('checkout_title')}</Text>
                <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common_close')}>
                  <Ionicons name="close" size={22} color={colors.foreground} />
                </Pressable>
              </View>

              <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>{t('checkout_total')}</Text>
              <Text style={styles.total}>{formatMoney(total)}</Text>

              <Text style={styles.label}>{t('checkout_phone')}</Text>
              <Input
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholder="5xxxxxxx"
                maxLength={16}
                testID="checkout-phone"
              />

              <View style={styles.addrHeader}>
                <Text style={styles.label}>{t('address_label')}</Text>
                <Pressable onPress={openCreate} style={styles.addBtn}>
                  <Ionicons name="add-circle-outline" size={18} color={colors.accent} />
                  <Text style={styles.addBtnText}>{t('checkout_add_address')}</Text>
                </Pressable>
              </View>

              {addressesQuery.isLoading ? (
                <ActivityIndicator color={colors.primary} />
              ) : addresses.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Text style={styles.hint}>{t('checkout_no_addresses')}</Text>
                  <Button variant="outline" onPress={openCreate}>
                    {t('checkout_add_address')}
                  </Button>
                </View>
              ) : (
                addresses.map((a) => {
                  const active = a.id === addressId;
                  return (
                    <View key={a.id} style={[styles.addr, active && styles.addrActive]}>
                      <Pressable onPress={() => setAddressId(a.id)} style={styles.addrMain}>
                        <Text style={styles.addrTitle}>
                          {a.label || a.fullName || t('address_label')}
                          {a.isDefault ? ` · ${t('checkout_default_address')}` : ''}
                        </Text>
                        <Text style={styles.addrLine}>
                          {[a.line1, a.municipality, a.province].filter(Boolean).join(', ')}
                        </Text>
                        {a.phone ? <Text style={styles.addrLine}>{a.phone}</Text> : null}
                      </Pressable>
                      <View style={styles.addrActions}>
                        {!a.isDefault ? (
                          <Pressable onPress={() => makeDefault(a)} hitSlop={8}>
                            <Text style={styles.actionLink}>{t('checkout_set_default')}</Text>
                          </Pressable>
                        ) : null}
                        <Pressable onPress={() => openEdit(a)} hitSlop={8}>
                          <Ionicons name="create-outline" size={18} color={colors.primary} />
                        </Pressable>
                        <Pressable onPress={() => confirmDelete(a)} hitSlop={8}>
                          <Ionicons name="trash-outline" size={18} color={colors.destructive} />
                        </Pressable>
                      </View>
                    </View>
                  );
                })
              )}

              {resumeOrderNumber && !payUncertain ? (
                <Text style={styles.resume}>{t('checkout_resuming', { order: resumeOrderNumber })}</Text>
              ) : null}

              {payUncertain ? (
                <View style={styles.uncertainBox} testID="checkout-pay-uncertain">
                  <Text style={styles.resume}>{t('pay_uncertain_box')}</Text>
                  {resumeOrderNumber ? (
                    <Button onPress={() => void resumeFromSession(resumeOrderNumber)} loading={busy}>
                      {t('pay_resume_order', { order: resumeOrderNumber })}
                    </Button>
                  ) : null}
                  <Button
                    variant="accent"
                    disabled={busy}
                    onPress={() => goToOrders(resumeOrderNumber)}
                    testID="checkout-open-orders"
                  >
                    {t('orders_open')}
                  </Button>
                  <Button
                    variant="outline"
                    disabled={busy || !cart?.items.length || addresses.length === 0}
                    onPress={() =>
                      showConfirmDialog({
                        title: t('pay_again_title'),
                        message: t('pay_again_confirm'),
                        confirmLabel: t('pay_again_title'),
                        destructive: true,
                        testID: 'checkout-tm-pay-again',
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
                      onClose();
                    }}
                    hitSlop={8}
                  >
                    <Text style={styles.actionLink}>{t('pay_checked_close')}</Text>
                  </Pressable>
                </View>
              ) : (
                <Button
                  onPress={() => void submit()}
                  loading={busy}
                  disabled={!cart?.items.length || addresses.length === 0}
                  testID="checkout-pay"
                >
                  {t('pay_transfermovil')}
                </Button>
              )}
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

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
    </>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  keyboard: {
    width: '100%',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '92%',
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.foreground },
  body: { padding: spacing.lg, gap: 10, paddingBottom: spacing['3xl'] },
  label: { fontFamily: fonts.medium, fontSize: 13, color: colors.mutedForeground, marginTop: 4 },
  total: { fontFamily: fonts.bold, fontSize: 24, color: colors.primary },
  hint: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
  emptyBox: { gap: 10 },
  addrHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  addBtnText: { fontFamily: fonts.semibold, fontSize: 13, color: colors.accent },
  addr: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    gap: 8,
  },
  addrActive: { borderColor: colors.primary, backgroundColor: colors.muted },
  addrMain: { gap: 2 },
  addrTitle: { fontFamily: fonts.semibold, fontSize: 14, color: colors.foreground },
  addrLine: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
  addrActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 14,
  },
  actionLink: { fontFamily: fonts.medium, fontSize: 12, color: colors.accent },
  resume: { fontFamily: fonts.medium, fontSize: 12, color: colors.warning },
  uncertainBox: { gap: 10 },
});
}
