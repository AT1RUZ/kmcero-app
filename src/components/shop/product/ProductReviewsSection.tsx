import React, { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { fetchProductReviews, type ProductReviewItem } from '../../../api/shop';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';

type Props = {
  productId: string;
  /** Rating agregado del catálogo (averageRating). */
  rating?: number;
  reviewCount?: number;
  active?: boolean;
  testID?: string;
};

function Stars({ value, colors }: { value: number; colors: ColorTokens }) {
  const full = Math.max(0, Math.min(5, Math.round(value)));
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Ionicons
          key={n}
          name={n <= full ? 'star' : 'star-outline'}
          size={14}
          color={n <= full ? colors.star : colors.starEmpty}
        />
      ))}
    </View>
  );
}

function ReviewRow({
  review,
  colors,
  styles,
}: {
  review: ProductReviewItem;
  colors: ColorTokens;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.reviewCard} testID={`product-review-${review.id}`}>
      <View style={styles.reviewHeader}>
        <Stars value={review.rating} colors={colors} />
        <Text style={styles.reviewMeta} numberOfLines={1}>
          {review.authorName}
          {review.createdAtLabel ? ` · ${review.createdAtLabel}` : ''}
        </Text>
      </View>
      {review.comment ? <Text style={styles.reviewBody}>{review.comment}</Text> : null}
    </View>
  );
}

/** Sección de reseñas: datos reales vía `productReviews` (vacío / error honestos). */
export function ProductReviewsSection({
  productId,
  rating,
  reviewCount,
  active = true,
  testID = 'product-reviews-section',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reviews, setReviews] = useState<ProductReviewItem[]>([]);

  useEffect(() => {
    if (!active || !productId) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    setReviews([]);
    fetchProductReviews(productId, { limit: 8, offset: 0 })
      .then((list) => {
        if (!cancelled) setReviews(list);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [active, productId]);

  const summaryCount =
    typeof reviewCount === 'number' ? reviewCount : reviews.length > 0 ? reviews.length : undefined;

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.titleRow}>
        <Text style={styles.title}>{t('product_modal_reviews_title')}</Text>
        {typeof rating === 'number' ? (
          <View style={styles.summary}>
            <Ionicons name="star" size={14} color={colors.star} />
            <Text style={styles.summaryText}>{rating.toFixed(1)}</Text>
            {typeof summaryCount === 'number' ? (
              <Text style={styles.summaryCount}>
                {t('product_reviews', { count: summaryCount })}
              </Text>
            ) : null}
          </View>
        ) : null}
      </View>

      {loading ? (
        <View style={styles.center} testID={`${testID}-loading`}>
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : error ? (
        <Text style={styles.empty} testID={`${testID}-error`}>
          {t('product_modal_reviews_error')}
        </Text>
      ) : reviews.length === 0 ? (
        <Text style={styles.empty} testID={`${testID}-empty`}>
          {t('product_modal_reviews_empty')}
        </Text>
      ) : (
        <View style={styles.list}>
          {reviews.map((r) => (
            <ReviewRow key={r.id} review={r} colors={colors} styles={styles} />
          ))}
        </View>
      )}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      marginTop: spacing.md,
      paddingTop: spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    titleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      marginBottom: spacing.sm,
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 11,
      letterSpacing: 0.4,
      textTransform: 'uppercase',
      color: colors.mutedForeground,
    },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    summaryText: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
    },
    summaryCount: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    center: {
      paddingVertical: spacing.lg,
      alignItems: 'center',
    },
    empty: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      fontStyle: 'italic',
      paddingVertical: spacing.sm,
    },
    list: {
      gap: spacing.sm,
    },
    reviewCard: {
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.secondary,
      padding: spacing.md,
      gap: 6,
    },
    reviewHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      flexWrap: 'wrap',
    },
    reviewMeta: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      flexShrink: 1,
    },
    reviewBody: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.foreground,
    },
  });
}
