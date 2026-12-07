import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { CatalogProduct } from '../../api/shop';
import { resolveMediaUrl, stockLabelFromServer } from '../../api/shop';
import { MediaImage } from '../ui/MediaImage';
import { t } from '../../i18n';
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';

type Props = {
  product: CatalogProduct;
  inCart?: boolean;
  onPress: () => void;
  testID?: string;
};

export function ProductCard({ product, inCart, onPress, testID }: Props) {
  const stock = stockLabelFromServer(product.stockAvailabilityTier, product.isInStock);
  const imageUri = resolveMediaUrl(product.images[0]);

  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${product.title}, $${product.price.toFixed(2)}`}
    >
      <View style={styles.imageWrap}>
        <MediaImage
          uri={imageUri}
          placeholder={require('../../../assets/brand/placeholder2.webp')}
          thumbnail
          style={styles.image}
          resizeMode="cover"
        />
      </View>
      <View style={styles.meta}>
        {product.categoryName ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{product.categoryName}</Text>
          </View>
        ) : null}
        <Text style={styles.name} numberOfLines={2}>
          {product.title}
        </Text>
        <Text style={styles.price}>
          ${product.price.toFixed(2)}
          <Text style={styles.usd}> USD</Text>
        </Text>
        {product.unitOfMeasure ? (
          <Text style={styles.unit}>{t('product_per_unit', { unit: product.unitOfMeasure })}</Text>
        ) : null}
        <Text style={[styles.stock, { color: stock.color }]}>
          {inCart ? t('product_in_cart') : stock.text}
        </Text>
        {typeof product.rating === 'number' ? (
          <View style={styles.ratingRow}>
            {Array.from({ length: 5 }).map((_, i) => (
              <Ionicons
                key={i}
                name={i < Math.round(product.rating!) ? 'star' : 'star-outline'}
                size={14}
                color={i < Math.round(product.rating!) ? colors.star : colors.starEmpty}
              />
            ))}
            <Text style={styles.ratingText}>{product.rating.toFixed(1)}</Text>
            {typeof product.reviewCount === 'number' ? (
              <Text style={styles.reviews}>{t('product_reviews', { count: product.reviewCount })}</Text>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1 },
  imageWrap: {
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  image: { width: '100%', height: '100%' },
  meta: { marginTop: 6, alignItems: 'center', gap: 2 },
  badge: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginBottom: 4,
  },
  badgeText: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.foreground,
  },
  name: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.foreground,
    textAlign: 'center',
  },
  price: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.primary,
  },
  usd: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.mutedForeground,
  },
  unit: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.mutedForeground,
  },
  stock: {
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    marginTop: 2,
  },
  ratingText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
    marginLeft: 4,
  },
  reviews: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.mutedForeground,
  },
});
