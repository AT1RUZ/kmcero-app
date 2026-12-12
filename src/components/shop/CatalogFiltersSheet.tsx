import { useTheme } from '../../theme/ThemeProvider';
/**
 * Sheet de filtros de catálogo (P6.2): categorías, tiendas (`seller.name`), ratings, precio.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../ui/Button';
import { t } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export type CatalogCategoryOption = {
  slug: string;
  name: string;
};

export type CatalogFilterValues = {
  categorySlugs: string[];
  brands: string[];
  ratings: number[];
  minPrice?: number;
  maxPrice?: number;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  onApply: (values: CatalogFilterValues) => void;
  value: CatalogFilterValues;
  /** Categorías del bootstrap (slug + nombre). */
  categoryOptions?: CatalogCategoryOption[];
  /** Nombres de tienda (`seller.name`). */
  brandOptions: string[];
  /** Carga del listado completo de tiendas. */
  storesLoading?: boolean;
  priceBounds: { min: number; max: number };
};

const RATING_OPTIONS = [5, 4, 3, 2, 1] as const;

function parsePrice(raw: string): number | undefined {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

export function CatalogFiltersSheet({
  visible,
  onClose,
  onApply,
  value,
  categoryOptions = [],
  brandOptions,
  storesLoading = false,
  priceBounds,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [categorySlugs, setCategorySlugs] = useState<string[]>(value.categorySlugs);
  const [brands, setBrands] = useState<string[]>(value.brands);
  const [ratings, setRatings] = useState<number[]>(value.ratings);
  const [minText, setMinText] = useState(
    value.minPrice != null ? String(value.minPrice) : '',
  );
  const [maxText, setMaxText] = useState(
    value.maxPrice != null ? String(value.maxPrice) : '',
  );

  useEffect(() => {
    if (!visible) return;
    setCategorySlugs(value.categorySlugs);
    setBrands(value.brands);
    setRatings(value.ratings);
    setMinText(value.minPrice != null ? String(value.minPrice) : '');
    setMaxText(value.maxPrice != null ? String(value.maxPrice) : '');
  }, [visible, value]);

  const sortedCategories = useMemo(
    () =>
      [...categoryOptions].sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      ),
    [categoryOptions],
  );

  const sortedBrands = useMemo(
    () => [...brandOptions].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })),
    [brandOptions],
  );

  const toggleCategory = (slug: string) => {
    setCategorySlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug],
    );
  };

  const toggleBrand = (name: string) => {
    setBrands((prev) =>
      prev.includes(name) ? prev.filter((b) => b !== name) : [...prev, name],
    );
  };

  const toggleRating = (n: number) => {
    setRatings((prev) => (prev.includes(n) ? prev.filter((r) => r !== n) : [...prev, n]));
  };

  const apply = () => {
    let minPrice = parsePrice(minText);
    let maxPrice = parsePrice(maxText);
    if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
      const swap = minPrice;
      minPrice = maxPrice;
      maxPrice = swap;
    }
    if (priceBounds.max > priceBounds.min) {
      if (minPrice != null) {
        minPrice = Math.max(priceBounds.min, Math.min(minPrice, priceBounds.max));
      }
      if (maxPrice != null) {
        maxPrice = Math.max(priceBounds.min, Math.min(maxPrice, priceBounds.max));
      }
    }
    onApply({
      categorySlugs: [...categorySlugs].sort(),
      brands: [...brands].sort(),
      ratings: [...ratings].sort((a, b) => a - b),
      minPrice,
      maxPrice,
    });
    onClose();
  };

  const clear = () => {
    setCategorySlugs([]);
    setBrands([]);
    setRatings([]);
    setMinText('');
    setMaxText('');
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.avoid}
        >
          <View style={styles.sheet} testID="catalog-filters-sheet">
            <View style={styles.header}>
              <Text style={styles.title}>{t('shop_filters_title')}</Text>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t('common_close')}
                testID="catalog-filters-close"
              >
                <Ionicons name="close" size={22} color={colors.foreground} />
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.body}
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.section}>{t('shop_filters_categories')}</Text>
              {sortedCategories.length === 0 ? (
                <Text style={styles.hint}>{t('shop_filters_categories_empty')}</Text>
              ) : (
                <View style={styles.chips}>
                  <Pressable
                    style={[styles.chip, categorySlugs.length === 0 && styles.chipActive]}
                    onPress={() => setCategorySlugs([])}
                    testID="catalog-filter-category-all"
                    accessibilityRole="button"
                    accessibilityState={{ selected: categorySlugs.length === 0 }}
                    accessibilityLabel={t('shop_all')}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        categorySlugs.length === 0 && styles.chipTextActive,
                      ]}
                    >
                      {t('shop_all')}
                    </Text>
                  </Pressable>
                  {sortedCategories.map((cat) => {
                    const active = categorySlugs.includes(cat.slug);
                    return (
                      <Pressable
                        key={cat.slug}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => toggleCategory(cat.slug)}
                        testID={`catalog-filter-category-${cat.slug}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {cat.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Text style={styles.section}>{t('shop_filters_brands')}</Text>
              {storesLoading && sortedBrands.length === 0 ? (
                <View style={styles.storesLoading} testID="catalog-filters-stores-loading">
                  <ActivityIndicator color={colors.accent} />
                  <Text style={styles.hint}>{t('shop_filters_stores_loading')}</Text>
                </View>
              ) : sortedBrands.length === 0 ? (
                <Text style={styles.hint}>{t('shop_filters_brands_empty')}</Text>
              ) : (
                <View style={styles.chips}>
                  <Pressable
                    style={[styles.chip, brands.length === 0 && styles.chipActive]}
                    onPress={() => setBrands([])}
                    testID="catalog-filter-brand-all"
                    accessibilityRole="button"
                    accessibilityState={{ selected: brands.length === 0 }}
                    accessibilityLabel={t('shop_all')}
                  >
                    <Text
                      style={[styles.chipText, brands.length === 0 && styles.chipTextActive]}
                    >
                      {t('shop_all')}
                    </Text>
                  </Pressable>
                  {sortedBrands.map((name) => {
                    const active = brands.includes(name);
                    return (
                      <Pressable
                        key={name}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => toggleBrand(name)}
                        testID={`catalog-filter-brand-${name}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text style={[styles.chipText, active && styles.chipTextActive]}>
                          {name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <Text style={styles.section}>{t('shop_filters_ratings')}</Text>
              <View style={styles.chips}>
                {RATING_OPTIONS.map((n) => {
                  const active = ratings.includes(n);
                  return (
                    <Pressable
                      key={n}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => toggleRating(n)}
                      testID={`catalog-filter-rating-${n}`}
                      accessibilityLabel={t('shop_filters_rating_n', { n })}
                    >
                      <Ionicons
                        name="star"
                        size={12}
                        color={active ? colors.accentForeground : colors.star}
                      />
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{n}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.section}>{t('shop_filters_price')}</Text>
              <Text style={styles.hint}>
                {t('shop_filters_price_bounds', {
                  min: priceBounds.min.toFixed(2),
                  max: priceBounds.max.toFixed(2),
                })}
              </Text>
              <View style={styles.priceRow}>
                <View style={styles.priceField}>
                  <Text style={styles.priceLabel}>{t('shop_filters_price_min')}</Text>
                  <TextInput
                    style={styles.priceInput}
                    value={minText}
                    onChangeText={setMinText}
                    keyboardType="decimal-pad"
                    placeholder={priceBounds.min.toFixed(0)}
                    placeholderTextColor={colors.mutedForeground}
                    testID="catalog-filter-min-price"
                  />
                </View>
                <View style={styles.priceField}>
                  <Text style={styles.priceLabel}>{t('shop_filters_price_max')}</Text>
                  <TextInput
                    style={styles.priceInput}
                    value={maxText}
                    onChangeText={setMaxText}
                    keyboardType="decimal-pad"
                    placeholder={priceBounds.max.toFixed(0)}
                    placeholderTextColor={colors.mutedForeground}
                    testID="catalog-filter-max-price"
                  />
                </View>
              </View>
            </ScrollView>

            <View style={styles.footer}>
              <Button variant="outline" onPress={clear} style={styles.footerBtn} testID="catalog-filters-clear">
                {t('shop_filters_clear')}
              </Button>
              <Button onPress={apply} style={styles.footerBtn} testID="catalog-filters-apply">
                {t('shop_filters_apply')}
              </Button>
            </View>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export function catalogFiltersActive(value: CatalogFilterValues): boolean {
  return (
    value.categorySlugs.length > 0 ||
    value.brands.length > 0 ||
    value.ratings.length > 0 ||
    value.minPrice != null ||
    value.maxPrice != null
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  avoid: { maxHeight: '92%' },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    maxHeight: '100%',
    paddingBottom: spacing.md,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.foreground,
  },
  body: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: 8,
    paddingBottom: spacing.lg,
  },
  section: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.foreground,
    marginTop: spacing.sm,
  },
  hint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  storesLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: spacing.sm,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
  },
  chipTextActive: {
    color: colors.accentForeground,
    fontFamily: fonts.semibold,
  },
  priceRow: { flexDirection: 'row', gap: 12 },
  priceField: { flex: 1, gap: 4 },
  priceLabel: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
  },
  priceInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.foreground,
  },
  footer: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
  },
  footerBtn: { flex: 1 },
});
}
