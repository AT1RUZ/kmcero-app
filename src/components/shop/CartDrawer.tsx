import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CartShopItem } from '../../api/shop';
import { resolveMediaUrl } from '../../api/shop';
import { formatMoney, t } from '../../i18n';
import {
  formatCartExpiryCountdown,
  isCartExpired,
} from '../../lib/cartExpiry';
import { Button } from '../ui/Button';
import { MediaImage } from '../ui/MediaImage';
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export type CartLine = CartShopItem;

type Props = {
  visible: boolean;
  onClose: () => void;
  items: CartLine[];
  expiresAt?: string | null;
  totalOverride?: number | null;
  onUpdateQty: (id: string, qty: number) => void;
  onRemove: (id: string) => void;
  onCheckout?: () => void;
  busy?: boolean;
  /** Refetch en curso: evita flash de «carrito vacío» tras addToCart. */
  loading?: boolean;
  /** Refetch en background (hay items previos): indicador sutil. */
  refreshing?: boolean;
  canCheckout?: boolean;
  /** Cuando la reserva local llega a 0 — p. ej. refetch fresco del servidor. */
  onExpired?: () => void;
};

/** Cuenta atrás de la reserva del carrito (se refresca cada segundo mientras está abierto). */
function useExpiryLabel(expiresAt: string | null | undefined, active: boolean): string | null {
  const [label, setLabel] = useState(() => formatCartExpiryCountdown(expiresAt));
  useEffect(() => {
    setLabel(formatCartExpiryCountdown(expiresAt));
    if (!active || !expiresAt) return;
    const id = setInterval(() => setLabel(formatCartExpiryCountdown(expiresAt)), 1000);
    return () => clearInterval(id);
  }, [expiresAt, active]);
  return label;
}

export function CartDrawer({
  visible,
  onClose,
  items,
  expiresAt,
  totalOverride,
  onUpdateQty,
  onRemove,
  onCheckout,
  busy,
  loading,
  refreshing,
  canCheckout = true,
  onExpired,
}: Props) {
  const total =
    totalOverride ??
    items.reduce((sum, line) => sum + line.product.price * line.quantity, 0);
  const expired = isCartExpired(expiresAt);
  const expiryLabel = useExpiryLabel(expiresAt, visible && items.length > 0 && !expired);
  const showLoading = Boolean(loading) && items.length === 0;
  const showRefreshing = Boolean(refreshing) && items.length > 0;
  const expiredNotified = useRef(false);

  useEffect(() => {
    if (!visible) {
      expiredNotified.current = false;
      return;
    }
    if (!expired || !onExpired || expiredNotified.current) return;
    expiredNotified.current = true;
    onExpired();
  }, [visible, expired, onExpired]);

  const checkoutEnabled = items.length > 0 && canCheckout && !expired && !busy;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.dim} onPress={onClose} accessibilityLabel={t('common_close')} />
        <View style={styles.panel} testID="cart-drawer">
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="cart-outline" size={20} color={colors.foreground} />
              <Text style={styles.title}>{t('shop_cart')}</Text>
              {showRefreshing ? (
                <ActivityIndicator
                  size="small"
                  color={colors.primary}
                  testID="cart-refreshing"
                  style={{ marginLeft: 4 }}
                />
              ) : null}
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={t('common_close')}>
              <Ionicons name="close" size={22} color={colors.foreground} />
            </Pressable>
          </View>

          {expired && items.length > 0 ? (
            <View style={[styles.timer, styles.timerExpired]} testID="cart-expired-banner">
              <Ionicons name="alert-circle-outline" size={16} color="#991B1B" />
              <Text style={styles.timerExpiredText}>{t('cart_expired')}</Text>
            </View>
          ) : expiryLabel && items.length > 0 ? (
            <View style={styles.timer} testID="cart-expiry-banner">
              <Ionicons name="time-outline" size={16} color="#92400E" />
              <Text style={styles.timerText}>{t('cart_expires_in', { time: expiryLabel })}</Text>
            </View>
          ) : null}

          <ScrollView style={styles.list} contentContainerStyle={{ padding: spacing.md, gap: 12 }}>
            {showLoading ? (
              <View style={styles.loadingBox} testID="cart-loading">
                <ActivityIndicator color={colors.primary} />
                <Text style={[styles.empty, { marginTop: 0 }]}>{t('product_adding')}</Text>
              </View>
            ) : items.length === 0 ? (
              <Text style={styles.empty} testID="cart-empty">
                {expired ? t('cart_expired_empty') : t('cart_empty')}
              </Text>
            ) : (
              items.map((line) => {
                const imageUri = resolveMediaUrl(line.product.images[0]);
                return (
                  <View key={line.id} style={styles.item}>
                    <MediaImage
                      uri={imageUri}
                      placeholder={require('../../../assets/brand/placeholder2.webp')}
                      thumbnail
                      style={styles.thumb}
                    />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={styles.itemName} numberOfLines={2}>
                        {line.product.title || line.product.code || line.product.id}
                      </Text>
                      <Text style={styles.itemPrice}>${line.product.price.toFixed(2)}</Text>
                      <View style={styles.qtyRow}>
                        <Pressable
                          style={styles.qtyBtn}
                          disabled={busy || expired}
                          onPress={() => onUpdateQty(line.id, line.quantity - 1)}
                          accessibilityLabel={t('product_decrease')}
                        >
                          <Ionicons name="remove" size={14} color={colors.foreground} />
                        </Pressable>
                        <Text style={styles.qty}>{line.quantity}</Text>
                        <Pressable
                          style={styles.qtyBtn}
                          disabled={busy || expired}
                          onPress={() => onUpdateQty(line.id, line.quantity + 1)}
                          accessibilityLabel={t('product_increase')}
                        >
                          <Ionicons name="add" size={14} color={colors.foreground} />
                        </Pressable>
                        <Pressable
                          onPress={() => onRemove(line.id)}
                          disabled={busy}
                          style={{ marginLeft: 'auto' }}
                          hitSlop={8}
                          accessibilityLabel={t('cart_remove')}
                        >
                          <Ionicons name="trash-outline" size={18} color={colors.destructive} />
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={styles.footer}>
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{t('cart_total')}</Text>
              <Text style={styles.totalValue}>{formatMoney(total)}</Text>
            </View>
            {!canCheckout && items.length > 0 ? (
              <Text style={styles.hint}>{t('cart_verify_email_hint')}</Text>
            ) : null}
            {expired && items.length > 0 ? (
              <Text style={styles.hint}>{t('cart_expired_hint')}</Text>
            ) : null}
            <Button
              disabled={!checkoutEnabled}
              loading={busy}
              onPress={onCheckout}
              testID="cart-checkout"
            >
              {t('cart_checkout')}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end' },
  dim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' },
  panel: {
    width: '88%',
    maxWidth: 400,
    backgroundColor: colors.card,
    height: '100%',
  },
  header: {
    height: 56,
    paddingHorizontal: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.foreground },
  timer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 8,
    backgroundColor: '#FEF3C7',
  },
  timerExpired: { backgroundColor: '#FEE2E2' },
  timerText: { fontFamily: fonts.medium, fontSize: 13, color: '#92400E' },
  timerExpiredText: { fontFamily: fonts.medium, fontSize: 13, color: '#991B1B' },
  list: { flex: 1 },
  loadingBox: {
    marginTop: 40,
    alignItems: 'center',
    gap: 12,
  },
  empty: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.mutedForeground,
    textAlign: 'center',
    marginTop: 40,
  },
  item: {
    flexDirection: 'row',
    gap: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
  },
  thumb: { width: 64, height: 64, borderRadius: radius.md },
  itemName: { fontFamily: fonts.medium, fontSize: 13, color: colors.foreground },
  itemPrice: { fontFamily: fonts.bold, fontSize: 13, color: colors.primary },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  qtyBtn: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qty: { fontFamily: fonts.semibold, fontSize: 14, minWidth: 18, textAlign: 'center' },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    padding: spacing.md,
    gap: 12,
  },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  totalLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.mutedForeground },
  totalValue: { fontFamily: fonts.bold, fontSize: 18, color: colors.foreground },
  hint: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground, textAlign: 'center' },
});
