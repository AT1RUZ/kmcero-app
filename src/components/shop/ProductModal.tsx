import React, { useEffect, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { CatalogProduct } from '../../api/shop';
import { Button } from '../ui/Button';
import { t, userErrorMessage } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { ProductFulfillmentSection } from './product/ProductFulfillmentSection';
import { ProductImageGallery } from './product/ProductImageGallery';
import { ProductReviewsSection } from './product/ProductReviewsSection';
import { ProductSellerAvailabilityCards } from './product/ProductSellerAvailabilityCards';
import { productQtyBounds, stepProductQty } from './product/productModalQty';
import {
  displayDeliveryOptions,
  productModalSections,
} from './product/productModalSections';
import { useSubscribeToStockMutation, useStockSubscriptionsQuery, useUnsubscribeFromStockMutation } from '../../query/shopQueries';
import { useAuth } from '../../auth/AuthContext';

type Props = {
  product: CatalogProduct | null;
  visible: boolean;
  onClose: () => void;
  onAddToCart: (product: CatalogProduct, qty: number) => void;
  inCart?: boolean;
  onViewCart?: () => void;
  adding?: boolean;
  /** Cerrar modal y ir a login (escribir reseña). */
  onRequireLogin?: () => void;
};

export function ProductModal({
  product,
  visible,
  onClose,
  onAddToCart,
  inCart,
  onViewCart,
  adding,
  onRequireLogin,
}: Props) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const qtyIconColor = isDark ? colors.foreground : colors.mutedForeground;
  const [qty, setQty] = useState(1);
  const bounds = product
    ? productQtyBounds(product)
    : { minQ: 1, maxQ: undefined as number | undefined };
  const { minQ, maxQ } = bounds;
  const footerPad = Math.max(spacing.lg, insets.bottom);

  const auth = useAuth();
  const loggedIn = auth.hasToken && auth.status === 'authenticated';
  const out = product
    ? product.stockAvailabilityTier === 'OUT' || product.isInStock === false
    : false;
  const subscriptions = useStockSubscriptionsQuery(visible && loggedIn);
  const subscribeMutation = useSubscribeToStockMutation();
  const unsubscribeMutation = useUnsubscribeFromStockMutation();
  const subscribed = Boolean(
    product && subscriptions.data?.some((s) => s.productId === product.id),
  );
  const stockAlertBusy = subscribeMutation.isPending || unsubscribeMutation.isPending;
  const [stockFeedback, setStockFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (visible) setQty(minQ);
  }, [visible, product?.id, minQ]);

  useEffect(() => {
    setStockFeedback(null);
  }, [visible, product?.id]);

  if (!product) return null;

  const sections = productModalSections(product);
  const deliveryOpts = displayDeliveryOptions(product.deliveryOptions);

  const onToggleStockAlert = () => {
    if (!product || stockAlertBusy) return;
    if (!loggedIn) {
      onRequireLogin?.();
      return;
    }
    setStockFeedback(null);
    if (subscribed) {
      unsubscribeMutation.mutate(product.id, {
        onSuccess: () =>
          setStockFeedback({ tone: 'success', message: t('stock_notify_removed') }),
        onError: (err) =>
          setStockFeedback({
            tone: 'error',
            message: userErrorMessage(err, 'stock_notify_failed'),
          }),
      });
    } else {
      subscribeMutation.mutate(product.id, {
        onSuccess: () =>
          setStockFeedback({ tone: 'success', message: t('stock_notify_saved') }),
        onError: (err) =>
          setStockFeedback({
            tone: 'error',
            message: userErrorMessage(err, 'stock_notify_failed'),
          }),
      });
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { paddingBottom: footerPad }]}>
          <Pressable
            style={styles.close}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('common_close')}
            testID="product-close"
          >
            <Ionicons name="close" size={22} color={colors.foreground} />
          </Pressable>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <ProductImageGallery images={product.images} />

            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{product.title}</Text>
                {product.categoryName ? (
                  <Text style={styles.category}>{product.categoryName}</Text>
                ) : null}
                {sections.ratingSummary ? (
                  <View style={styles.ratingRow} testID="product-rating-summary">
                    {(product.reviewCount ?? 0) > 0 ? (
                      <>
                        <Ionicons name="star" size={16} color={colors.star} />
                        {typeof product.rating === 'number' ? (
                          <Text style={styles.rating}>{product.rating.toFixed(1)}</Text>
                        ) : null}
                        <Text style={styles.reviews}>
                          {t('product_reviews', { count: product.reviewCount ?? 0 })}
                        </Text>
                      </>
                    ) : (
                      <Text style={styles.reviewsNone} testID="product-rating-none">
                        {t('product_modal_reviews_none')}
                      </Text>
                    )}
                  </View>
                ) : null}
              </View>
              <View style={styles.priceCol}>
                <Text style={styles.price}>${product.price.toFixed(2)}</Text>
                {product.unitOfMeasure ? (
                  <Text style={styles.unit}>USD/{product.unitOfMeasure}</Text>
                ) : null}
              </View>
            </View>

            {sections.sellerAvailabilityCards ? (
              <ProductSellerAvailabilityCards
                sellerName={product.brand}
                stockAvailabilityTier={product.stockAvailabilityTier}
                isInStock={product.isInStock}
              />
            ) : null}

            {sections.descriptionCard ? (
              <View style={styles.descCard} testID="product-description-card">
                <Text style={styles.sectionLabel}>{t('product_modal_description_label')}</Text>
                <Text style={styles.desc}>{product.description}</Text>
              </View>
            ) : null}

            <ProductFulfillmentSection
              productId={product.id}
              deliveryOptions={deliveryOpts}
              paymentMethods={product.paymentMethods}
              shippingPrice={product.shippingPrice}
              freeShipping={product.freeShipping}
              sellerName={product.brand}
              showDelivery={sections.deliveryOptions}
              showPayment={sections.paymentOptions}
              active={visible}
            />

            {sections.highDemandQueue ? (
              <Text style={styles.queueHint}>{t('product_queue_hint')}</Text>
            ) : null}

            {sections.dailyLimitsFromProduct ? (
              <Text style={styles.queueHint} testID="product-daily-limits">
                {minQ > 1 && maxQ != null
                  ? t('product_daily_limits', { min: minQ, max: maxQ })
                  : maxQ != null
                    ? t('product_daily_max', { max: maxQ })
                    : t('product_daily_min', { min: minQ })}
              </Text>
            ) : null}

            {sections.reviewsSection ? (
              <ProductReviewsSection
                productId={product.id}
                rating={product.rating}
                reviewCount={product.reviewCount}
                active={visible}
                onRequireLogin={onRequireLogin}
              />
            ) : null}
          </ScrollView>

          {/* Footer fijo fuera del scroll — mismo patrón que CartDrawer / CatalogFiltersSheet. */}
          <View style={styles.footer} testID="product-cta-footer">
            <View style={styles.qtyRow}>
              <Text style={styles.qtyLabel}>{t('product_quantity')}</Text>
              <View style={styles.qtyControls} testID="product-qty-controls">
                <Pressable
                  style={styles.qtyBtn}
                  onPress={() => setQty((q) => stepProductQty(q, -1, minQ, maxQ))}
                  disabled={adding}
                  accessibilityRole="button"
                  accessibilityLabel={t('product_decrease')}
                  testID="product-qty-decrease"
                >
                  <Ionicons name="remove" size={18} color={qtyIconColor} />
                </Pressable>
                <Text style={styles.qtyValue} testID="product-qty-value">
                  {qty}
                </Text>
                <Pressable
                  style={styles.qtyBtn}
                  onPress={() => setQty((q) => stepProductQty(q, 1, minQ, maxQ))}
                  disabled={adding}
                  accessibilityRole="button"
                  accessibilityLabel={t('product_increase')}
                  testID="product-qty-increase"
                >
                  <Ionicons name="add" size={18} color={qtyIconColor} />
                </Pressable>
              </View>
            </View>

            {/* Ver carrito solo con inCart confirmado; durante adding no sustituir el CTA. */}
            {inCart && !adding ? (
              <Button variant="outline" onPress={onViewCart} testID="product-view-cart">
                {t('product_view_in_cart')}
              </Button>
            ) : (
              <Button
                variant="accent"
                onPress={() => onAddToCart(product, qty)}
                disabled={out || adding}
                loading={adding}
                testID="product-add-to-cart"
              >
                {out ? t('out_of_stock') : t('shop_add_to_cart')}
              </Button>
            )}
            <View testID="product-stock-alert">
              <Button
                variant="outline"
                onPress={onToggleStockAlert}
                loading={stockAlertBusy}
                disabled={stockAlertBusy}
                testID="product-stock-alert-toggle"
              >
                {subscribed ? t('stock_notify_remove') : t('stock_notify_me')}
              </Button>
              {stockFeedback ? (
                <Text
                  style={[
                    styles.stockAlertHint,
                    {
                      color:
                        stockFeedback.tone === 'error'
                          ? colors.destructive
                          : colors.success,
                    },
                  ]}
                  testID="product-stock-alert-feedback"
                >
                  {stockFeedback.message}
                </Text>
              ) : null}
              {subscribed ? (
                <Text style={styles.stockAlertHint}>{t('stock_notify_active')}</Text>
              ) : null}
            </View>
            {adding ? (
              <View style={styles.addingRow} testID="product-adding-status">
                <ActivityIndicator size="small" color={colors.accent} />
                <Text style={styles.addingText}>{t('product_adding')}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens, isDark: boolean) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.45)',
      justifyContent: 'flex-end',
    },
    sheet: {
      maxHeight: '88%',
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.xl,
      borderTopRightRadius: radius.xl,
      paddingTop: spacing.sm,
      paddingHorizontal: spacing.lg,
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
    },
    scrollContent: {
      /** Holgura bajo la X absoluta (evitar el antiguo ~48px). */
      paddingTop: spacing.lg,
      paddingBottom: spacing.md,
    },
    footer: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      paddingTop: spacing.md,
      gap: 12,
      backgroundColor: colors.card,
    },
    close: {
      position: 'absolute',
      right: 12,
      top: 12,
      zIndex: 2,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.secondary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    header: {
      flexDirection: 'row',
      gap: 12,
      marginBottom: spacing.sm,
    },
    name: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.foreground,
    },
    category: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      marginTop: 2,
    },
    ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 6 },
    rating: { fontFamily: fonts.medium, fontSize: 13, color: colors.foreground },
    reviews: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
    reviewsNone: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      fontStyle: 'italic',
    },
    priceCol: { alignItems: 'flex-end' },
    price: { fontFamily: fonts.bold, fontSize: 26, color: colors.primary },
    unit: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
    sectionLabel: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
      marginBottom: 6,
    },
    descCard: {
      marginTop: 4,
      padding: spacing.md,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.secondary,
    },
    desc: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.mutedForeground,
      lineHeight: 20,
    },
    queueHint: {
      marginTop: 8,
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.warning,
    },
    qtyRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    qtyLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.foreground },
    qtyControls: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      /** Píldora adaptativa: muted+borde en light, surface oscura en dark. */
      backgroundColor: isDark ? colors.background : colors.muted,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.full,
      paddingHorizontal: 8,
      paddingVertical: 6,
      overflow: 'hidden',
    },
    qtyBtn: {
      width: 36,
      height: 36,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    qtyValue: {
      fontFamily: fonts.semibold,
      fontSize: 17,
      minWidth: 32,
      textAlign: 'center',
      color: colors.foreground,
    },
    addingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    addingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
    stockAlertHint: {
      marginTop: 6,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      textAlign: 'center',
    },
  });
}
