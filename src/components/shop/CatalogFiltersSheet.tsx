import { useTheme } from '../../theme/ThemeProvider';
/**
 * Sheet de filtros de catálogo (P6.2): categorías, tiendas (`seller.name`), rating mínimo, precio.
 * Secciones en acordeón (una abierta) para escalar listas largas.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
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

/** Duración compartida: altura del body + rotación de la flecha. */
const SECTION_EXPAND_MS = 560;
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '../ui/Button';
import { t } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export type CatalogCategoryOption = {
  slug: string;
  name: string;
  productCount?: number;
};

export type CatalogFilterValues = {
  categorySlugs: string[];
  brands: string[];
  /** Mínimo de estrellas: `[]` o `[min]` (la query expande a min..5). */
  ratings: number[];
  minPrice?: number;
  maxPrice?: number;
};

type FilterSectionId = 'categories' | 'stores' | 'ratings' | 'price';

type Props = {
  visible: boolean;
  onClose: () => void;
  onApply: (values: CatalogFilterValues) => void;
  value: CatalogFilterValues;
  /** Categorías del bootstrap (slug + nombre). */
  categoryOptions?: CatalogCategoryOption[];
  /** Bootstrap de categorías aún cargando. */
  categoriesLoading?: boolean;
  /** Nombres de tienda (`seller.name`). */
  brandOptions: string[];
  /** Carga del listado completo de tiendas. */
  storesLoading?: boolean;
  priceBounds: { min: number; max: number };
};

const RATING_OPTIONS = [5, 4, 3, 2, 1] as const;
const STORES_PAGE_SIZE = 24;

const EMPTY_FILTERS: CatalogFilterValues = {
  categorySlugs: [],
  brands: [],
  ratings: [],
};

function parsePrice(raw: string): number | undefined {
  const trimmed = raw.trim().replace(',', '.');
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

function minRatingFromValue(ratings: number[]): number | null {
  if (!ratings.length) return null;
  return Math.min(...ratings);
}

type ExpandedMap = Record<FilterSectionId, boolean>;

function initialExpandedMap(value: CatalogFilterValues): ExpandedMap {
  const categories = value.categorySlugs.length > 0;
  const stores = value.brands.length > 0;
  const ratings = value.ratings.length > 0;
  const price = value.minPrice != null || value.maxPrice != null;
  const any = categories || stores || ratings || price;
  return {
    categories: any ? categories : true,
    stores,
    ratings,
    price,
  };
}

type FilterSectionProps = {
  title: string;
  summary: string;
  expanded: boolean;
  onToggle: () => void;
  testID: string;
  colors: ColorTokens;
  styles: ReturnType<typeof createStyles>;
  children: React.ReactNode;
};

function FilterSection({
  title,
  summary,
  expanded,
  onToggle,
  testID,
  colors,
  styles,
  children,
}: FilterSectionProps) {
  const rotateAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const heightAnim = useRef(new Animated.Value(expanded ? 1 : 0)).current;
  const [contentHeight, setContentHeight] = useState(0);
  const [bodyMounted, setBodyMounted] = useState(expanded);

  useEffect(() => {
    if (expanded) setBodyMounted(true);

    Animated.parallel([
      Animated.timing(rotateAnim, {
        toValue: expanded ? 1 : 0,
        duration: SECTION_EXPAND_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(heightAnim, {
        toValue: expanded ? 1 : 0,
        duration: SECTION_EXPAND_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }),
    ]).start(({ finished }) => {
      if (finished && !expanded) setBodyMounted(false);
    });
  }, [expanded, rotateAnim, heightAnim]);

  const chevronRotate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  const animatedHeight = heightAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, Math.max(contentHeight, 1)],
  });

  const bodyOpacity = heightAnim.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [0, 0.55, 1],
  });

  return (
    <View style={styles.sectionBlock} testID={testID}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${title}. ${summary}`}
        testID={`${testID}-toggle`}
        hitSlop={4}
        style={({ pressed }) => [
          styles.sectionHeader,
          pressed && styles.sectionHeaderPressed,
        ]}
      >
        <View style={styles.sectionHeaderText}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
            {title}
          </Text>
          {summary ? <Text style={styles.sectionSummary}>{summary}</Text> : null}
        </View>
        <Animated.View
          style={[styles.chevronWrap, { transform: [{ rotate: chevronRotate }] }]}
        >
          <Ionicons
            name="chevron-down"
            size={22}
            color={expanded ? colors.accent : colors.mutedForeground}
          />
        </Animated.View>
      </Pressable>
      {bodyMounted ? (
        <Animated.View
          style={[
            styles.sectionBodyClip,
            {
              height: contentHeight > 0 ? animatedHeight : undefined,
              opacity: bodyOpacity,
            },
          ]}
          pointerEvents={expanded ? 'auto' : 'none'}
        >
          <View
            style={[
              styles.sectionBody,
              contentHeight > 0 ? styles.sectionBodyMeasure : null,
            ]}
            onLayout={(e) => {
              const h = Math.ceil(e.nativeEvent.layout.height);
              if (h > 0 && Math.abs(h - contentHeight) > 1) {
                setContentHeight(h);
              }
            }}
          >
            {children}
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

export function CatalogFiltersSheet({
  visible,
  onClose,
  onApply,
  value,
  categoryOptions = [],
  categoriesLoading = false,
  brandOptions,
  storesLoading = false,
  priceBounds,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [categorySlugs, setCategorySlugs] = useState<string[]>(value.categorySlugs);
  const [brands, setBrands] = useState<string[]>(value.brands);
  const [minRating, setMinRating] = useState<number | null>(minRatingFromValue(value.ratings));
  const [minText, setMinText] = useState(
    value.minPrice != null ? String(value.minPrice) : '',
  );
  const [maxText, setMaxText] = useState(
    value.maxPrice != null ? String(value.maxPrice) : '',
  );
  // Buscador de tiendas desactivado por ahora.
  // const [storeQuery, setStoreQuery] = useState('');
  const [storesVisibleCount, setStoresVisibleCount] = useState(STORES_PAGE_SIZE);
  const [expandedMap, setExpandedMap] = useState<ExpandedMap>(() =>
    initialExpandedMap(value),
  );

  useEffect(() => {
    if (!visible) return;
    setCategorySlugs(value.categorySlugs);
    setBrands(value.brands);
    setMinRating(minRatingFromValue(value.ratings));
    setMinText(value.minPrice != null ? String(value.minPrice) : '');
    setMaxText(value.maxPrice != null ? String(value.maxPrice) : '');
    // setStoreQuery('');
    setStoresVisibleCount(STORES_PAGE_SIZE);
    setExpandedMap(initialExpandedMap(value));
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

  // Sin búsqueda local: listar tiendas paginadas tal cual.
  const filteredBrands = sortedBrands;
  // const filteredBrands = useMemo(() => {
  //   const q = storeQuery.trim().toLocaleLowerCase();
  //   if (!q) return sortedBrands;
  //   return sortedBrands.filter((name) => name.toLocaleLowerCase().includes(q));
  // }, [sortedBrands, storeQuery]);

  const visibleBrands = filteredBrands.slice(0, storesVisibleCount);
  const hasMoreStores = filteredBrands.length > storesVisibleCount;

  const categoriesSummary =
    categorySlugs.length === 0
      ? t('shop_filters_summary_all')
      : t('shop_filters_summary_n', { n: categorySlugs.length });

  const storesSummary =
    brands.length === 0
      ? t('shop_filters_summary_all')
      : t('shop_filters_summary_n', { n: brands.length });

  const ratingsSummary =
    minRating != null ? t('shop_filters_rating_min_short', { n: minRating }) : t('shop_filters_summary_none');

  const draftMin = parsePrice(minText);
  const draftMax = parsePrice(maxText);
  const priceSummary =
    draftMin != null || draftMax != null
      ? t('shop_filters_summary_price', {
          min: draftMin != null ? String(draftMin) : '…',
          max: draftMax != null ? String(draftMax) : '…',
        })
      : t('shop_filters_summary_none');

  const toggleSection = (id: FilterSectionId) => {
    setExpandedMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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

  const selectMinRating = (n: number) => {
    setMinRating((prev) => (prev === n ? null : n));
  };

  const buildValues = (): CatalogFilterValues => {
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
    return {
      categorySlugs: [...categorySlugs].sort(),
      brands: [...brands].sort(),
      ratings: minRating != null ? [minRating] : [],
      minPrice,
      maxPrice,
    };
  };

  const apply = () => {
    onApply(buildValues());
    onClose();
  };

  const clearAndApply = () => {
    setCategorySlugs([]);
    setBrands([]);
    setMinRating(null);
    setMinText('');
    setMaxText('');
    // setStoreQuery('');
    setExpandedMap({ categories: true, stores: false, ratings: false, price: false });
    onApply({ ...EMPTY_FILTERS });
    onClose();
  };

  const footerPad = Math.max(spacing.md, insets.bottom);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        {/* flex:1 encima del sheet — no absoluteFill (robaba toques del acordeón). */}
        <Pressable
          style={styles.backdropDismiss}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={t('common_close')}
          testID="catalog-filters-backdrop"
        />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.avoid}
        >
          <View style={[styles.sheet, { paddingBottom: footerPad }]} testID="catalog-filters-sheet">
            <View style={styles.handleWrap} accessibilityElementsHidden>
              <View style={styles.handle} />
            </View>
            <View style={styles.header}>
              <Text style={styles.title}>{t('shop_filters_title')}</Text>
              <Pressable
                onPress={onClose}
                style={styles.headerCloseBtn}
                accessibilityRole="button"
                accessibilityLabel={t('common_close')}
                testID="catalog-filters-close"
              >
                <Ionicons name="close" size={22} color={colors.mutedForeground} />
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.body}
              showsVerticalScrollIndicator={false}
            >
              <FilterSection
                title={t('shop_filters_categories')}
                summary={categoriesSummary}
                expanded={expandedMap.categories}
                onToggle={() => toggleSection('categories')}
                testID="catalog-filters-section-categories"
                colors={colors}
                styles={styles}
              >
                {categoriesLoading && sortedCategories.length === 0 ? (
                  <View style={styles.inlineLoading} testID="catalog-filters-categories-loading">
                    <ActivityIndicator color={colors.accent} />
                    <Text style={styles.hint}>{t('shop_filters_categories_loading')}</Text>
                  </View>
                ) : sortedCategories.length === 0 ? (
                  <Text style={styles.hint}>{t('shop_filters_categories_empty')}</Text>
                ) : (
                  <View style={styles.chips}>
                    <Pressable
                      style={[
                        styles.chip,
                        styles.chipAll,
                        categorySlugs.length === 0 && styles.chipActive,
                      ]}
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
                      const a11yLabel =
                        cat.productCount != null
                          ? `${cat.name} (${cat.productCount})`
                          : cat.name;
                      return (
                        <Pressable
                          key={cat.slug}
                          style={[styles.chip, active && styles.chipActive]}
                          onPress={() => toggleCategory(cat.slug)}
                          testID={`catalog-filter-category-${cat.slug}`}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          accessibilityLabel={a11yLabel}
                        >
                          <Text style={[styles.chipText, active && styles.chipTextActive]}>
                            {cat.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </FilterSection>

              <FilterSection
                title={t('shop_filters_brands')}
                summary={storesSummary}
                expanded={expandedMap.stores}
                onToggle={() => toggleSection('stores')}
                testID="catalog-filters-section-stores"
                colors={colors}
                styles={styles}
              >
                {storesLoading && sortedBrands.length === 0 ? (
                  <View style={styles.inlineLoading} testID="catalog-filters-stores-loading">
                    <ActivityIndicator color={colors.accent} />
                    <Text style={styles.hint}>{t('shop_filters_stores_loading')}</Text>
                  </View>
                ) : sortedBrands.length === 0 ? (
                  <Text style={styles.hint}>{t('shop_filters_brands_empty')}</Text>
                ) : (
                  <View style={styles.storesBlock}>
                    {/* Buscador de tiendas — desactivado por ahora
                    <View style={styles.storeSearchRow}>
                      <Ionicons name="search-outline" size={16} color={colors.mutedForeground} />
                      <TextInput
                        style={styles.storeSearchInput}
                        value={storeQuery}
                        onChangeText={(text) => {
                          setStoreQuery(text);
                          setStoresVisibleCount(STORES_PAGE_SIZE);
                        }}
                        placeholder={t('shop_filters_stores_search')}
                        placeholderTextColor={colors.mutedForeground}
                        autoCorrect={false}
                        autoCapitalize="none"
                        testID="catalog-filter-stores-search"
                      />
                      {storeQuery.length > 0 ? (
                        <Pressable
                          onPress={() => {
                            setStoreQuery('');
                            setStoresVisibleCount(STORES_PAGE_SIZE);
                          }}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel={t('common_close')}
                          testID="catalog-filter-stores-search-clear"
                        >
                          <Ionicons name="close-circle" size={16} color={colors.mutedForeground} />
                        </Pressable>
                      ) : null}
                    </View>
                    */}
                    <View style={styles.chips}>
                      <Pressable
                        style={[
                          styles.chip,
                          styles.chipAll,
                          brands.length === 0 && styles.chipActive,
                        ]}
                        onPress={() => setBrands([])}
                        testID="catalog-filter-brand-all"
                        accessibilityRole="button"
                        accessibilityState={{ selected: brands.length === 0 }}
                        accessibilityLabel={t('shop_all')}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            brands.length === 0 && styles.chipTextActive,
                          ]}
                        >
                          {t('shop_all')}
                        </Text>
                      </Pressable>
                      {visibleBrands.map((name) => {
                        const active = brands.includes(name);
                        return (
                          <Pressable
                            key={name}
                            style={[styles.chip, active && styles.chipActive]}
                            onPress={() => toggleBrand(name)}
                            testID={`catalog-filter-brand-${name}`}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            accessibilityLabel={name}
                          >
                            <Text style={[styles.chipText, active && styles.chipTextActive]}>
                              {name}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    {/* {filteredBrands.length === 0 ? (
                      <Text style={styles.hint}>{t('shop_filters_stores_search_empty')}</Text>
                    ) : null} */}
                    {hasMoreStores ? (
                      <Pressable
                        onPress={() => setStoresVisibleCount((n) => n + STORES_PAGE_SIZE)}
                        style={styles.showMoreBtn}
                        testID="catalog-filter-stores-show-more"
                        accessibilityRole="button"
                      >
                        <Text style={styles.showMoreText}>
                          {t('shop_filters_stores_show_more', {
                            remaining: filteredBrands.length - storesVisibleCount,
                          })}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                )}
              </FilterSection>

              <FilterSection
                title={t('shop_filters_ratings')}
                summary={ratingsSummary}
                expanded={expandedMap.ratings}
                onToggle={() => toggleSection('ratings')}
                testID="catalog-filters-section-ratings"
                colors={colors}
                styles={styles}
              >
                <Text style={styles.hint}>{t('shop_filters_ratings_hint')}</Text>
                <View style={styles.chips}>
                  {RATING_OPTIONS.map((n) => {
                    const active = minRating === n;
                    return (
                      <Pressable
                        key={n}
                        style={[styles.chip, styles.chipCompact, active && styles.chipActive]}
                        onPress={() => selectMinRating(n)}
                        testID={`catalog-filter-rating-${n}`}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        accessibilityLabel={t('shop_filters_rating_min_n', { n })}
                      >
                        <Ionicons
                          name="star"
                          size={11}
                          color={active ? colors.accentForeground : colors.star}
                        />
                        <Text
                          style={[
                            styles.chipText,
                            styles.chipTextCompact,
                            active && styles.chipTextActive,
                          ]}
                        >
                          {t('shop_filters_rating_min_short', { n })}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </FilterSection>

              <FilterSection
                title={t('shop_filters_price')}
                summary={priceSummary}
                expanded={expandedMap.price}
                onToggle={() => toggleSection('price')}
                testID="catalog-filters-section-price"
                colors={colors}
                styles={styles}
              >
                <View style={styles.priceBlock}>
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
                </View>
              </FilterSection>
            </ScrollView>

            <View style={styles.footer}>
              <Button
                variant="outline"
                onPress={clearAndApply}
                style={styles.footerBtn}
                testID="catalog-filters-clear"
              >
                {t('shop_filters_clear')}
              </Button>
              <Button
                variant="accent"
                onPress={apply}
                style={styles.footerBtn}
                testID="catalog-filters-apply"
              >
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
  return catalogFiltersCount(value) > 0;
}

/** Número de criterios activos para badge del pill Filters. */
export function catalogFiltersCount(value: CatalogFilterValues): number {
  return (
    value.categorySlugs.length +
    value.brands.length +
    (value.ratings.length > 0 ? 1 : 0) +
    (value.minPrice != null || value.maxPrice != null ? 1 : 0)
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: colors.overlay,
    },
    backdropDismiss: {
      flex: 1,
    },
    avoid: { maxHeight: '92%', width: '100%' },
    sheet: {
      backgroundColor: colors.card,
      borderTopLeftRadius: radius.lg,
      borderTopRightRadius: radius.lg,
      maxHeight: '100%',
      width: '100%',
    },
    handleWrap: {
      alignItems: 'center',
      paddingTop: spacing.sm,
      paddingBottom: 2,
    },
    handle: {
      width: 36,
      height: 5,
      borderRadius: radius.full,
      backgroundColor: colors.mutedForeground,
      opacity: 0.35,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.md,
      paddingTop: spacing.sm,
      paddingBottom: spacing.md,
      minHeight: 52,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    headerCloseBtn: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: -10,
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.foreground,
      flex: 1,
      paddingRight: spacing.sm,
    },
    body: {
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      gap: 4,
      paddingBottom: spacing.lg,
    },
    sectionBlock: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      minHeight: 44,
      paddingVertical: 14,
      paddingHorizontal: 4,
      marginHorizontal: -4,
      borderRadius: radius.sm,
      backgroundColor: 'transparent',
    },
    sectionHeaderPressed: {
      backgroundColor: colors.muted,
    },
    sectionHeaderText: {
      flex: 1,
      gap: 2,
      justifyContent: 'center',
    },
    sectionTitle: {
      fontFamily: fonts.semibold,
      fontSize: 14,
    },
    sectionSummary: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    chevronWrap: {
      width: 32,
      height: 32,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionBodyClip: {
      overflow: 'hidden',
    },
    sectionBody: {
      gap: 8,
      paddingBottom: spacing.md,
    },
    sectionBodyMeasure: {
      position: 'absolute',
      left: 0,
      right: 0,
      top: 0,
    },
    hint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
    inlineLoading: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: spacing.sm,
    },
    storesBlock: { gap: 8 },
    storeSearchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      paddingHorizontal: 10,
      paddingVertical: Platform.OS === 'ios' ? 10 : 4,
    },
    storeSearchInput: {
      flex: 1,
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.foreground,
      paddingVertical: 6,
    },
    showMoreBtn: {
      alignSelf: 'flex-start',
      paddingVertical: 8,
      minHeight: 44,
      justifyContent: 'center',
    },
    showMoreText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: colors.accent,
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
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      backgroundColor: colors.card,
      borderRadius: radius.full,
      paddingHorizontal: 12,
      paddingVertical: 8,
    },
    chipCompact: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      gap: 3,
    },
    chipAll: {
      backgroundColor: colors.background,
      borderColor: colors.border,
    },
    chipAllSelected: {
      backgroundColor: colors.muted,
      borderColor: colors.border,
    },
    chipAllTextSelected: {
      color: colors.foreground,
      fontFamily: fonts.semibold,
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
    chipTextCompact: {
      fontSize: 11,
    },
    chipTextActive: {
      color: colors.accentForeground,
      fontFamily: fonts.semibold,
    },
    priceBlock: {
      gap: 10,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      borderRadius: radius.md,
      backgroundColor: colors.background,
      padding: spacing.md,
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
      backgroundColor: colors.card,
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
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
    },
    footerBtn: { flex: 1 },
  });
}
