import React, { useEffect, useRef, useState, useMemo } from 'react';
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
  earliestCartItemExpiresAt,
  formatCartExpiryCountdown,
  isCartExpired,
  resolveCartExpiryFooter,
} from '../../lib/cartExpiry';
import { showConfirmDialog } from '../../lib/feedback';
import { Button } from '../ui/Button';
import { MediaImage } from '../ui/MediaImage';
import { type ColorTokens, radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export type CartLine = CartShopItem;

type Props = {
  visible: boolean;
  onClose: () => void;
  items: CartLine[];
  /** Countdown; si falta, se deriva del `expiresAt` más temprano de las líneas. */
  expiresAt?: string | null;
  totalOverride?: number | null;
  onUpdateQty: (id: string, qty: number) => void;
  onRemove: (id: string) => void;
  onCheckout?: () => void;
  busy?: boolean;
  /** Texto mientras `busy` (p. ej. cola de reserva). */
  busyLabel?: string | null;
  /** Refetch en curso: evita flash de «carrito vacío» tras addToCart. */
  loading?: boolean;
  /** Refetch en background (hay items previos): indicador sutil. */
  refreshing?: boolean;
  canCheckout?: boolean;
  /** Cuando la reserva local llega a 0 — p. ej. refetch fresco del servidor. */
  onExpired?: () => void;
};

function lineUnitPrice(line: CartLine): number {
  return line.price ?? line.product.price;
}

function dailyLimitHint(line: CartLine): string | null {
  const min = line.product.dailyMinQuantityPerUser;
  const max = line.product.dailyMaxQuantityPerUser;
  const hasMin = typeof min === 'number' && min > 1;
  const hasMax = typeof max === 'number' && max > 0;
  if (!hasMin && !hasMax) return null;
  if (hasMin && hasMax) return t('product_daily_limits', { min: min!, max: max! });
  if (hasMax) return t('product_daily_max', { max: max! });
  return t('product_daily_min', { min: min! });
}

/**
 * Tick cada segundo mientras el drawer está abierto y hay deadline.
 * `expired` usa el mismo `now` del tick; el interval se limpia al desactivar o al vencer.
 */
function useCartExpiryTick(
  expiresAt: string | null | undefined,
  active: boolean,
): { label: string | null; expired: boolean } {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t0 = Date.now();
    setNow(t0);
    if (!active || !expiresAt) return;
    if (isCartExpired(expiresAt, t0)) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (isCartExpired(expiresAt, t)) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [expiresAt, active]);
  const expired = isCartExpired(expiresAt, now);
  return {
    label: formatCartExpiryCountdown(expiresAt, now),
    expired,
  };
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
  busyLabel,
  loading,
  refreshing,
  canCheckout = true,
  onExpired,
}: Props) {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const qtyIconColor = isDark ? colors.foreground : colors.mutedForeground;
  const resolvedExpiresAt = expiresAt ?? earliestCartItemExpiresAt(items);
  const total =
    totalOverride ??
    items.reduce((sum, line) => sum + lineUnitPrice(line) * line.quantity, 0);
  const tickActive = visible && items.length > 0 && Boolean(resolvedExpiresAt);
  const { label: expiryLabel, expired } = useCartExpiryTick(resolvedExpiresAt, tickActive);
  // C19: badge encima del total (paridad web CartTimer).
  const expiryFooter = expired
    ? items.length > 0 && resolvedExpiresAt
      ? ({ kind: 'expired' } as const)
      : null
    : expiryLabel
      ? ({ kind: 'countdown', label: expiryLabel } as const)
      : resolveCartExpiryFooter(resolvedExpiresAt, items.length);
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

  const confirmRemove = (id: string) => {
    showConfirmDialog({
      title: t('cart_remove_confirm_title'),
      message: t('cart_remove_confirm_body'),
      confirmLabel: t('cart_remove'),
      destructive: true,
      testID: 'cart-remove-confirm',
      onConfirm: () => onRemove(id),
    });
  };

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

          {busy && busyLabel?.trim() ? (
            <View style={styles.queueBanner} testID="cart-reservation-busy">
              <ActivityIndicator size="small" color="#1E3A8A" />
              <Text style={styles.queueText}>{busyLabel.trim()}</Text>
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
                const limits = dailyLimitHint(line);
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
                      <Text style={styles.itemPrice}>${lineUnitPrice(line).toFixed(2)}</Text>
                      {limits ? <Text style={styles.limitHint}>{limits}</Text> : null}
                      {line.product.highDemandReservationQueue ? (
                        <Text style={styles.limitHint}>{t('product_queue_hint')}</Text>
                      ) : null}
                      <View style={styles.qtyRow}>
                        <View style={styles.qtyControls}>
                          <Pressable
                            style={styles.qtyBtn}
                            disabled={busy || expired}
                            onPress={() => {
                              if (line.quantity <= 1) {
                                confirmRemove(line.id);
                                return;
                              }
                              onUpdateQty(line.id, line.quantity - 1);
                            }}
                            accessibilityLabel={t('product_decrease')}
                          >
                            <Ionicons name="remove" size={16} color={qtyIconColor} />
                          </Pressable>
                          <Text style={styles.qty}>{line.quantity}</Text>
                          <Pressable
                            style={styles.qtyBtn}
                            disabled={busy || expired}
                            onPress={() => {
                              const max = line.product.dailyMaxQuantityPerUser;
                              if (typeof max === 'number' && line.quantity >= max) return;
                              onUpdateQty(line.id, line.quantity + 1);
                            }}
                            accessibilityLabel={t('product_increase')}
                          >
                            <Ionicons name="add" size={16} color={qtyIconColor} />
                          </Pressable>
                        </View>
                        <Pressable
                          onPress={() => confirmRemove(line.id)}
                          disabled={busy}
                          style={{ marginLeft: 'auto' }}
                          hitSlop={8}
                          accessibilityLabel={t('cart_remove')}
                          testID={`cart-remove-${line.id}`}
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
            {expiryFooter?.kind === 'expired' ? (
              <View style={[styles.timerRow, styles.timerExpired]} testID="cart-expired-banner">
                <Ionicons name="alert-circle" size={16} color={colors.destructive} />
                <Text style={styles.timerExpiredText}>{t('cart_expired')}</Text>
              </View>
            ) : expiryFooter?.kind === 'countdown' ? (
              <View
                style={styles.timerRow}
                testID="cart-expiry-banner"
                accessibilityLabel={t('cart_expires_in', { time: expiryFooter.label })}
              >
                <Text style={styles.timerCaption} numberOfLines={1}>
                  {t('cart_expires_label')}
                </Text>
                <View style={styles.timerBadge} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
                  <Ionicons name="time-outline" size={13} color={colors.accentForeground} />
                  <Text style={styles.timerBadgeText} testID="cart-expiry-countdown">
                    {expiryFooter.label}
                  </Text>
                </View>
              </View>
            ) : null}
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
              variant="accent"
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

function createStyles(colors: ColorTokens, isDark: boolean) {
  return StyleSheet.create({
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
  queueBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 8,
    backgroundColor: '#DBEAFE',
  },
  queueText: { fontFamily: fonts.medium, fontSize: 13, color: '#1E3A8A', flexShrink: 1 },
  /** Contador tipo notificación encima del total (badge accent + MM:SS). */
  timerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  timerExpired: {
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    backgroundColor: colors.muted,
  },
  timerCaption: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.mutedForeground,
    flexShrink: 1,
  },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 26,
    paddingHorizontal: 10,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  timerBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    lineHeight: 16,
    color: colors.accentForeground,
    fontVariant: ['tabular-nums'],
  },
  timerExpiredText: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.destructive,
    flexShrink: 1,
  },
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
  limitHint: { fontFamily: fonts.regular, fontSize: 11, color: colors.mutedForeground },
  qtyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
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
    minWidth: 22,
    textAlign: 'center',
    color: colors.foreground,
  },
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
}
