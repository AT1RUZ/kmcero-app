import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CatalogProduct } from '../../api/shop';
import { resolveMediaUrl, stockLabelFromServer } from '../../api/shop';
import { MediaImage } from '../ui/MediaImage';
import { t } from '../../i18n';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';

type Props = {
  product: CatalogProduct;
  inCart?: boolean;
  onPress: () => void;
  testID?: string;
};

export function ProductCard({ product, inCart, onPress, testID }: Props) {
  const { colors } = useTheme();
  const stock = stockLabelFromServer(product.stockAvailabilityTier, product.isInStock);
  const imageUri = resolveMediaUrl(product.images[0]);
  const outOfStock =
    product.isInStock === false || product.stockAvailabilityTier === 'OUT';
  const stockLabel = inCart && !outOfStock ? t('product_in_cart') : stock.text;
  const stockChipBorder =
    inCart && !outOfStock ? colors.accent : stock.color;
  const stockChipBg =
    inCart && !outOfStock ? `${colors.accent}22` : `${stock.color}18`;
  const stockChipFg = inCart && !outOfStock ? colors.accent : stock.color;

  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${product.title}, $${product.price.toFixed(2)}`}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={[styles.imageWrap, { backgroundColor: colors.background }]}>
        <MediaImage
          uri={imageUri}
          placeholder={require('../../../assets/brand/placeholder2.webp')}
          thumbnail
          style={styles.image}
          resizeMode="cover"
        />
        {outOfStock ? (
          <View style={styles.soldOutOverlay} pointerEvents="none">
            <Text style={styles.soldOutLabel}>{t('out_of_stock')}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.meta}>
        <Text style={[styles.name, { color: colors.foreground }]} numberOfLines={2}>
          {product.title}
        </Text>

        <View style={styles.priceRatingRow}>
          <Text style={[styles.price, { color: colors.accent }]} numberOfLines={1}>
            ${product.price.toFixed(2)}
            <Text style={[styles.usd, { color: colors.mutedForeground }]}> USD</Text>
          </Text>
          {typeof product.rating === 'number' ? (
            <View style={styles.ratingRow}>
              <Ionicons name="star" size={12} color={colors.star} />
              <Text style={[styles.ratingText, { color: colors.foreground }]}>
                {product.rating.toFixed(1)}
              </Text>
              {typeof product.reviewCount === 'number' ? (
                <Text style={[styles.reviews, { color: colors.mutedForeground }]}>
                  {t('product_reviews', { count: product.reviewCount })}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.chipRow}>
          {product.brand ? (
            <View
              style={[styles.chip, { borderColor: colors.border, backgroundColor: colors.card }]}
            >
              <Text style={[styles.chipText, { color: colors.mutedForeground }]} numberOfLines={1}>
                {product.brand}
              </Text>
            </View>
          ) : null}
          <View
            style={[
              styles.chip,
              { borderColor: stockChipBorder, backgroundColor: stockChipBg },
            ]}
            testID={testID ? `${testID}-stock` : undefined}
          >
            <Text style={[styles.chipText, { color: stockChipFg }]} numberOfLines={1}>
              {stockLabel}
            </Text>
          </View>
        </View>

        {product.unitOfMeasure ? (
          <Text style={[styles.unit, { color: colors.mutedForeground }]}>
            {t('product_per_unit', { unit: product.unitOfMeasure })}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1 },
  cardPressed: { opacity: 0.92 },
  imageWrap: {
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  soldOutOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  soldOutLabel: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  meta: {
    marginTop: 8,
    alignItems: 'flex-start',
    gap: 4,
  },
  name: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  priceRatingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    width: '100%',
  },
  price: {
    fontFamily: fonts.bold,
    fontSize: 15,
    flexShrink: 0,
  },
  usd: {
    fontFamily: fonts.regular,
    fontSize: 10,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    width: '100%',
  },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 10,
  },
  unit: {
    fontFamily: fonts.regular,
    fontSize: 10,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  ratingText: {
    fontFamily: fonts.medium,
    fontSize: 12,
  },
  reviews: {
    fontFamily: fonts.regular,
    fontSize: 10,
  },
});
