import React, { useEffect, useState } from 'react';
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
import type { CatalogProduct } from '../../api/shop';
import { resolveMediaUrl, stockLabelFromServer } from '../../api/shop';
import { Button } from '../ui/Button';
import { MediaImage } from '../ui/MediaImage';
import { t } from '../../i18n';
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  product: CatalogProduct | null;
  visible: boolean;
  onClose: () => void;
  onAddToCart: (product: CatalogProduct, qty: number) => void;
  inCart?: boolean;
  onViewCart?: () => void;
  adding?: boolean;
  statusMessage?: string | null;
};

export function ProductModal({
  product,
  visible,
  onClose,
  onAddToCart,
  inCart,
  onViewCart,
  adding,
  statusMessage,
}: Props) {
  const [qty, setQty] = useState(1);
  const minQ = Math.max(1, product?.dailyMinQuantityPerUser ?? 1);

  useEffect(() => {
    if (visible) setQty(minQ);
  }, [visible, product?.id, minQ]);

  if (!product) return null;

  const stock = stockLabelFromServer(product.stockAvailabilityTier, product.isInStock);
  const out = product.stockAvailabilityTier === 'OUT' || product.isInStock === false;
  const imageUri = resolveMediaUrl(product.images[0]);
  const maxQ = product.dailyMaxQuantityPerUser ?? undefined;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Pressable
            style={styles.close}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t('common_close')}
            testID="product-close"
          >
            <Ionicons name="close" size={22} color={colors.foreground} />
          </Pressable>

          <ScrollView showsVerticalScrollIndicator={false}>
            <MediaImage
              uri={imageUri}
              placeholder={require('../../../assets/brand/placeholder2.webp')}
              style={styles.image}
              resizeMode="cover"
            />

            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>{product.title}</Text>
                {product.categoryName ? (
                  <Text style={styles.category}>{product.categoryName}</Text>
                ) : null}
                {typeof product.rating === 'number' ? (
                  <View style={styles.ratingRow}>
                    <Ionicons name="star" size={16} color={colors.star} />
                    <Text style={styles.rating}>{product.rating.toFixed(1)}</Text>
                    {typeof product.reviewCount === 'number' ? (
                      <Text style={styles.reviews}>
                        {t('product_reviews', { count: product.reviewCount })}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
                <Text style={[styles.stock, { color: stock.color }]}>{stock.text}</Text>
              </View>
              <View style={styles.priceCol}>
                <Text style={styles.price}>${product.price.toFixed(2)}</Text>
                {product.unitOfMeasure ? (
                  <Text style={styles.unit}>USD/{product.unitOfMeasure}</Text>
                ) : null}
              </View>
            </View>

            {product.description ? <Text style={styles.desc}>{product.description}</Text> : null}

            {product.highDemandReservationQueue ? (
              <Text style={styles.queueHint}>{t('product_queue_hint')}</Text>
            ) : null}

            {minQ > 1 || maxQ != null ? (
              <Text style={styles.queueHint} testID="product-daily-limits">
                {minQ > 1 && maxQ != null
                  ? t('product_daily_limits', { min: minQ, max: maxQ })
                  : maxQ != null
                    ? t('product_daily_max', { max: maxQ })
                    : t('product_daily_min', { min: minQ })}
              </Text>
            ) : null}

            <View style={styles.qtyRow}>
              <Text style={styles.qtyLabel}>{t('product_quantity')}</Text>
              <View style={styles.qtyControls}>
                <Pressable
                  style={styles.qtyBtn}
                  onPress={() => setQty((q) => Math.max(minQ, q - 1))}
                  disabled={adding}
                  accessibilityRole="button"
                  accessibilityLabel={t('product_decrease')}
                  testID="product-qty-decrease"
                >
                  <Ionicons name="remove" size={16} color={colors.foreground} />
                </Pressable>
                <Text style={styles.qtyValue}>{qty}</Text>
                <Pressable
                  style={styles.qtyBtn}
                  onPress={() =>
                    setQty((q) => (maxQ !== undefined ? Math.min(maxQ, q + 1) : q + 1))
                  }
                  disabled={adding}
                  accessibilityRole="button"
                  accessibilityLabel={t('product_increase')}
                  testID="product-qty-increase"
                >
                  <Ionicons name="add" size={16} color={colors.foreground} />
                </Pressable>
              </View>
            </View>

            {statusMessage ? <Text style={styles.status}>{statusMessage}</Text> : null}

            {inCart ? (
              <Button
                variant="outline"
                onPress={onViewCart}
                style={{ marginTop: 12 }}
                testID="product-view-cart"
              >
                {t('product_view_in_cart')}
              </Button>
            ) : (
              <Button
                onPress={() => onAddToCart(product, qty)}
                style={{ marginTop: 12 }}
                disabled={out || adding}
                loading={adding}
                testID="product-add-to-cart"
              >
                {out ? t('out_of_stock') : t('shop_add_to_cart')}
              </Button>
            )}
            {adding ? (
              <View style={styles.addingRow}>
                <ActivityIndicator size="small" color={colors.accent} />
                <Text style={styles.addingText}>{statusMessage || t('product_adding')}</Text>
              </View>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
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
    padding: spacing.lg,
    paddingBottom: spacing['3xl'],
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
  image: {
    width: '100%',
    height: 220,
    borderRadius: radius.lg,
    marginBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: spacing.md,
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
  stock: { fontFamily: fonts.medium, fontSize: 12, marginTop: 6 },
  priceCol: { alignItems: 'flex-end' },
  price: { fontFamily: fonts.bold, fontSize: 26, color: colors.primary },
  unit: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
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
    color: '#92400E',
  },
  qtyRow: {
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  qtyLabel: { fontFamily: fonts.medium, fontSize: 14, color: colors.foreground },
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  qtyBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyValue: { fontFamily: fonts.semibold, fontSize: 16, minWidth: 24, textAlign: 'center' },
  status: {
    marginTop: 10,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.accent,
  },
  addingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  addingText: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
});
