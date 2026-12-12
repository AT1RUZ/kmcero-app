import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { ensureFreshDevicePass } from '../api/attest';
import { ApiError } from '../api/errors';
import { invalidateMeta } from '../api/metaStore';
import {
  clearActiveTmPay,
  hydrateActiveTmPay,
  requireHumanPass,
  type AddToCartStep,
  type AltchaSolveProgress,
} from '../api/purchase';
import type { CatalogProduct } from '../api/shop';
import { resolveMediaUrl } from '../api/shop';
import type { ClientPayResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import {
  CatalogFiltersSheet,
  catalogFiltersActive,
  type CatalogFilterValues,
} from '../components/shop/CatalogFiltersSheet';
import { CatalogProductSkeleton } from '../components/shop/CatalogProductSkeleton';
import { CartDrawer } from '../components/shop/CartDrawer';
import { CartFab } from '../components/shop/CartFab';
import { CheckoutTmModal } from '../components/shop/CheckoutTmModal';
import { HumanPassRenewModal } from '../components/shop/HumanPassRenewModal';
import { ProductCard } from '../components/shop/ProductCard';
import { ProductModal } from '../components/shop/ProductModal';
import { ShopHeader } from '../components/shop/ShopHeader';
import { SortDropdown, type ShopSortBy } from '../components/shop/SortDropdown';
import { TransfermovilPayModal } from '../components/shop/TransfermovilPayModal';
import { Button } from '../components/ui/Button';
import { MediaImage } from '../components/ui/MediaImage';
import { NavigateFn, ScreenParams } from '../navigation/types';
import {
  flattenProductPages,
  useAddToCartMutation,
  useMyCartShopQuery,
  useProductQuery,
  useRemoveFromCartMutation,
  useShopBootstrapQuery,
  useShopProductsQuery,
  useUpdateCartItemMutation,
} from '../query/shopQueries';
import { t, userErrorMessage } from '../i18n';
import { diag, logError } from '../telemetry/logger';
import { BOTTOM_PILL_CONTENT_GAP, type ColorTokens, radius } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

const EMPTY_FILTERS: CatalogFilterValues = {
  brands: [],
  ratings: [],
};
type Props = {
  onNavigate: NavigateFn;
  isLoggedIn?: boolean;
  params?: ScreenParams['shop'];
  /** Dentro de BuyerTabShell: FAB se eleva sobre el tab bar. */
  embeddedInTabs?: boolean;
};

export function ShopScreen({ onNavigate, isLoggedIn, params, embeddedInTabs }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const auth = useAuth();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<CatalogProduct | null>(null);
  const [deepLinkProductId, setDeepLinkProductId] = useState<string | null>(
    params?.productId ?? null,
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [tmPay, setTmPay] = useState<ClientPayResponse | null>(null);
  const [tmOpen, setTmOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewMessage, setRenewMessage] = useState<string | undefined>(undefined);
  const [addStatus, setAddStatus] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<ShopSortBy>('featured');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilterValues>(EMPTY_FILTERS);
  const [knownBrands, setKnownBrands] = useState<string[]>([]);

  const bootstrap = useShopBootstrapQuery(true);
  const productsQuery = useShopProductsQuery({
    search,
    categorySlug: selectedCategory,
    sortBy,
    brands: catalogFilters.brands,
    ratings: catalogFilters.ratings,
    minPrice: catalogFilters.minPrice,
    maxPrice: catalogFilters.maxPrice,
  });
  const cartQuery = useMyCartShopQuery(Boolean(isLoggedIn && auth.emailVerified));
  const deepProductQuery = useProductQuery(deepLinkProductId, Boolean(deepLinkProductId));
  const addMutation = useAddToCartMutation();
  const updateMutation = useUpdateCartItemMutation();
  const removeMutation = useRemoveFromCartMutation();

  // Si Android mató la app durante TM, restaurar QR/poll desde SecureStore.
  useEffect(() => {
    if (!isLoggedIn) return;
    let cancelled = false;
    void hydrateActiveTmPay()
      .then((pay) => {
        if (cancelled || !pay) return;
        setTmPay(pay);
        setTmOpen(true);
      })
      .catch((err) => logError(err, 'shop.hydrateTmPay'));
    return () => {
      cancelled = true;
    };
  }, [isLoggedIn]);

  useEffect(() => {
    if (params?.productId) setDeepLinkProductId(params.productId);
  }, [params?.productId]);

  useEffect(() => {
    if (deepProductQuery.data) {
      setSelectedProduct(deepProductQuery.data);
      setDeepLinkProductId(null);
      return;
    }
    if (deepProductQuery.isError && deepLinkProductId) {
      Alert.alert(t('shop_product'), t('shop_product_open_failed'));
      setDeepLinkProductId(null);
    }
  }, [deepProductQuery.data, deepProductQuery.isError, deepLinkProductId]);

  const categories = bootstrap.data?.categories ?? [];
  const featured = bootstrap.data?.featuredProducts ?? [];
  const priceBounds = bootstrap.data?.productPriceBounds ?? { min: 0, max: 0 };
  const { products, total } = useMemo(
    () => flattenProductPages(productsQuery.data?.pages),
    [productsQuery.data?.pages],
  );
  const filtersOn = catalogFiltersActive(catalogFilters);
  const cart = cartQuery.data;
  const cartItems = cart?.items ?? [];

  useEffect(() => {
    setKnownBrands((prev) => {
      const names = new Set(prev);
      let added = false;
      for (const p of [...featured, ...products]) {
        if (p.brand && !names.has(p.brand)) {
          names.add(p.brand);
          added = true;
        }
      }
      return added ? [...names].sort((a, b) => a.localeCompare(b)) : prev;
    });
  }, [featured, products]);

  const cartByProduct = useMemo(() => {
    const map = new Map<string, (typeof cartItems)[number]>();
    for (const line of cartItems) map.set(line.product.id, line);
    return map;
  }, [cartItems]);

  const loading = bootstrap.isLoading || productsQuery.isPending;
  const error = bootstrap.error ?? productsQuery.error;
  const offlineOrError = Boolean(error);
  const catalogNeedsHumanPass =
    error instanceof ApiError &&
    (error.code === 'HUMAN_PASS_REQUIRED' || error.action === 'renewHumanPass');
  const catalogNeedsLogin =
    !isLoggedIn &&
    error instanceof ApiError &&
    (catalogNeedsHumanPass || error.code === 'UNAUTHENTICATED');
  const catalogNeedsDevice =
    error instanceof ApiError &&
    (error.code === 'FORBIDDEN_EMPTY' ||
      error.code === 'CLIENT_OUT_OF_SYNC' ||
      error.code === 'NOT_FOUND_EMPTY' ||
      error.action === 'checkClockAndReattest' ||
      error.action === 'refreshMetaAndResync');

  const openHumanPass = useCallback((message?: string) => {
    setRenewMessage(message);
    setRenewOpen(true);
  }, []);
  const closeHumanPass = useCallback(() => {
    setRenewOpen(false);
    setRenewMessage(undefined);
  }, []);
  const onHumanPassRenewed = useCallback(() => {
    Alert.alert(t('human_pass_renewed_title'), t('human_pass_renewed_body'));
    void bootstrap.refetch();
    void productsQuery.refetch();
  }, [bootstrap, productsQuery]);

  // Catálogo: x-cs solo aplica con sesión (humanPassRenew exige JWT). Anónimo ve CTA login.
  const autoRenewOpened = useRef(false);
  useEffect(() => {
    if (!catalogNeedsHumanPass) {
      autoRenewOpened.current = false;
      return;
    }
    if (isLoggedIn && !autoRenewOpened.current) {
      autoRenewOpened.current = true;
      setRenewOpen(true);
    }
  }, [catalogNeedsHumanPass, isLoggedIn]);

  const retryCatalog = useCallback(async () => {
    try {
      invalidateMeta();
      await ensureFreshDevicePass(true);
    } catch (err) {
      logError(err, 'shop.retryCatalog.device');
    }
    void bootstrap.refetch();
    void productsQuery.refetch();
  }, [bootstrap, productsQuery]);

  const catalogErrorMessage = (() => {
    if (!error) return t('shop_catalog_error');
    if (catalogNeedsLogin) return t('shop_catalog_login_required');
    if (catalogNeedsDevice) return userErrorMessage(error, 'shop_catalog_device_error');
    return userErrorMessage(error, 'shop_catalog_error');
  })();

  const refetchCart = cartQuery.refetch;
  /** Cada apertura del drawer fuerza myCartShop fresco (no cache stale). */
  const openCart = useCallback(() => {
    setCartOpen(true);
    if (!(isLoggedIn && auth.emailVerified)) return;
    diag('cart', 'open refetch', { source: 'drawer' });
    void refetchCart();
  }, [isLoggedIn, auth.emailVerified, refetchCart]);
  const handleTmPaid = useCallback(() => {
    void refetchCart();
    Alert.alert(t('shop_paid_title'), t('shop_paid_body'));
  }, [refetchCart]);

  const stepStatusLabel = useCallback((step: AddToCartStep): string => {
    switch (step) {
      case 'pi':
        return t('product_adding_pi');
      case 'sync':
      case 'cx':
        return t('product_adding_cx');
      case 'mutate':
        return t('product_adding_mutate');
      case 'job':
        return t('product_adding_job');
      default:
        return t('product_adding');
    }
  }, []);

  const altchaProgressLabel = useCallback((progress: AltchaSolveProgress): string => {
    const seconds = Math.max(1, Math.round(progress.elapsedMs / 1000));
    return t('product_adding_cx_progress', {
      attempts: progress.attempts,
      seconds,
    });
  }, []);

  const promptHumanPassForCart = useCallback(() => {
    setSelectedProduct(null);
    setAddStatus(null);
    openHumanPass(t('cart_human_pass_needed_body'));
    Alert.alert(t('cart_human_pass_needed_title'), t('cart_human_pass_needed_body'));
  }, [openHumanPass]);

  const handleAddToCart = async (product: CatalogProduct, quantity: number) => {
    if (!isLoggedIn) {
      Alert.alert(t('shop_session'), t('shop_login_to_cart'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('enter'), onPress: () => onNavigate('login') },
      ]);
      return;
    }
    if (!auth.emailVerified) {
      Alert.alert(t('email_title'), t('shop_verify_email_body'), [
        { text: t('cancel'), style: 'cancel' },
        { text: t('shop_verify_action'), onPress: () => onNavigate('verificarEmail') },
      ]);
      return;
    }
    if (addMutation.isPending) return;

    // Antes de mutar: si falta x-cs, abrir renovación sin spinner eterno.
    try {
      await requireHumanPass();
    } catch (err) {
      if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
        diag('cart', 'FAIL', { code: 'HUMAN_PASS_REQUIRED', at: 'precheck' });
        promptHumanPassForCart();
        return;
      }
      logError(err, 'shop.addToCart.precheck');
      Alert.alert(t('shop_cart'), userErrorMessage(err, 'cart_add_failed'));
      return;
    }

    const ac = new AbortController();
    setAddStatus(t('product_adding'));
    try {
      // mutateAsync espera onSuccess (seed + invalidate/refetch myCart) antes de resolver.
      const res = await addMutation.mutateAsync({
        productId: product.id,
        quantity,
        signal: ac.signal,
        onStep: (step) => setAddStatus(stepStatusLabel(step)),
        onAltchaProgress: (progress) => setAddStatus(altchaProgressLabel(progress)),
      });
      setSelectedProduct(null);
      openCart();
      if (res.quantityCapped) Alert.alert(t('shop_cart'), t('shop_qty_capped'));
    } catch (err) {
      if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
        promptHumanPassForCart();
        return;
      }
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        onNavigate('verificarEmail');
        return;
      }
      if (err instanceof ApiError && err.code === 'CLIENT_OUT_OF_SYNC') {
        Alert.alert(t('shop_out_of_sync_title'), t('shop_out_of_sync_body'), [
          { text: t('common_close'), style: 'cancel' },
          {
            text: t('shop_renew_action'),
            onPress: () => {
              setSelectedProduct(null);
              openHumanPass();
            },
          },
        ]);
        return;
      }
      logError(err, 'shop.addToCart');
      const timeout =
        err instanceof ApiError &&
        err.code === 'NETWORK_ERROR' &&
        /tiempo de espera agotado/i.test(err.message);
      Alert.alert(t('shop_cart'), timeout ? t('cart_add_timeout') : userErrorMessage(err, 'cart_add_failed'));
    } finally {
      ac.abort();
      setAddStatus(null);
    }
  };

  const applySearch = () => setSearch(query.trim());

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ShopHeader onNavigate={onNavigate} isLoggedIn={isLoggedIn} />

      {offlineOrError ? (
        <View style={styles.bannerError} testID="shop-catalog-error">
          <Text style={styles.bannerErrorText}>{catalogErrorMessage}</Text>
          <View style={styles.bannerActions}>
            <Pressable onPress={() => void retryCatalog()} hitSlop={8} testID="shop-catalog-retry">
              <Text style={styles.retry}>{t('common_retry')}</Text>
            </Pressable>
            {catalogNeedsHumanPass && isLoggedIn ? (
              <Pressable onPress={() => openHumanPass()} hitSlop={8} testID="shop-catalog-renew">
                <Text style={styles.retry}>{t('shop_renew_action')}</Text>
              </Pressable>
            ) : null}
            {catalogNeedsLogin ? (
              <Pressable onPress={() => onNavigate('login')} hitSlop={8} testID="shop-catalog-login">
                <Text style={styles.retry}>{t('login_action')}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <FlatList
        testID="shop-product-list"
        data={products}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.listContent}
        refreshing={
          (productsQuery.isRefetching && !productsQuery.isFetchingNextPage) ||
          bootstrap.isRefetching
        }
        onRefresh={() => {
          void bootstrap.refetch();
          void productsQuery.refetch();
          if (isLoggedIn) void cartQuery.refetch();
        }}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (
            productsQuery.hasNextPage &&
            !productsQuery.isFetchingNextPage &&
            !productsQuery.isError
          ) {
            void productsQuery.fetchNextPage();
          }
        }}
        ListHeaderComponent={
          <View>
            {featured.length > 0 ? (
              <View style={styles.featuredBox}>
                <Text style={styles.featuredTitle}>{t('shop_featured_title')}</Text>
                <Text style={styles.featuredSub}>{t('shop_featured_sub')}</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 12, paddingVertical: 8 }}
                >
                  {featured.map((p) => {
                    const imageUri = resolveMediaUrl(p.images[0]);
                    return (
                      <Pressable
                        key={p.id}
                        style={styles.offerCard}
                        onPress={() => setSelectedProduct(p)}
                        testID={`featured-card-${p.id}`}
                      >
                        <View style={styles.offerImageWrap}>
                          <MediaImage
                            uri={imageUri}
                            placeholder={require('../../assets/brand/placeholder2.webp')}
                            thumbnail
                            style={styles.offerImage}
                            resizeMode="cover"
                          />
                        </View>
                        <View style={styles.offerBody}>
                          {p.categoryName ? (
                            <View style={styles.offerTag}>
                              <Text style={styles.offerTagText}>{p.categoryName}</Text>
                            </View>
                          ) : null}
                          <Text style={styles.offerTitle} numberOfLines={2}>
                            {p.title}
                          </Text>
                          <Text style={styles.offerPrice}>${p.price.toFixed(2)}</Text>
                          {typeof p.rating === 'number' ? (
                            <Text style={styles.offerMeta}>
                              {t('shop_reviews_rating', {
                                count: p.reviewCount ?? 0,
                                rating: p.rating.toFixed(1),
                              })}
                            </Text>
                          ) : null}
                        </View>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>
            ) : null}

            {/* C7: search debajo del carrusel featured (orden como web shopSection). */}
            <View style={styles.searchBar}>
              <Ionicons name="search" size={18} color={colors.mutedForeground} />
              <TextInput
                style={styles.searchInput}
                placeholder={t('shop_search_placeholder')}
                placeholderTextColor={colors.mutedForeground}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={applySearch}
                returnKeyType="search"
                maxLength={120}
                testID="shop-search-input"
              />
              {query ? (
                <Pressable
                  onPress={() => {
                    setQuery('');
                    setSearch('');
                  }}
                  hitSlop={8}
                  accessibilityLabel={t('shop_search_clear')}
                >
                  <Ionicons name="close-circle" size={18} color={colors.mutedForeground} />
                </Pressable>
              ) : (
                <Pressable
                  onPress={applySearch}
                  hitSlop={8}
                  accessibilityLabel={t('shop_search_submit')}
                >
                  <Ionicons name="arrow-forward-circle" size={20} color={colors.primary} />
                </Pressable>
              )}
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filtersRow}
            >
              <Pressable
                style={[styles.chip, !selectedCategory && styles.chipActive]}
                onPress={() => setSelectedCategory(null)}
              >
                <Text style={[styles.chipText, !selectedCategory && styles.chipTextActive]}>
                  {t('shop_all')}
                </Text>
              </Pressable>
              {categories.map((c) => (
                <Pressable
                  key={c.id}
                  style={[styles.chip, selectedCategory === c.slug && styles.chipActive]}
                  onPress={() =>
                    setSelectedCategory((prev) => (prev === c.slug ? null : c.slug))
                  }
                >
                  <Text
                    style={[
                      styles.chipText,
                      selectedCategory === c.slug && styles.chipTextActive,
                    ]}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.toolbar}>
              <Text style={styles.count}>
                {t('shop_count', { shown: products.length, total })}
              </Text>
              <View style={styles.toolbarActions}>
                <Pressable
                  style={[styles.sortBtn, filtersOn && styles.filterBtnActive]}
                  onPress={() => setFiltersOpen(true)}
                  testID="shop-filters-open"
                  accessibilityLabel={t('shop_filters')}
                >
                  <Ionicons
                    name="options-outline"
                    size={14}
                    color={filtersOn ? colors.primaryForeground : colors.foreground}
                  />
                  <Text style={[styles.sortText, filtersOn && styles.filterBtnTextActive]}>
                    {t('shop_filters')}
                  </Text>
                </Pressable>
                <SortDropdown value={sortBy} onChange={setSortBy} />
              </View>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <CatalogProductSkeleton testID="shop-loading" />
          ) : (
            <View style={styles.empty} testID="shop-empty">
              <Text style={styles.emptyTitle}>{t('shop_empty_title')}</Text>
              <Text style={styles.emptyDesc}>{t('shop_empty_desc')}</Text>
            </View>
          )
        }
        ListFooterComponent={
          productsQuery.isFetchingNextPage ? (
            <CatalogProductSkeleton count={2} testID="shop-loading-more" />
          ) : productsQuery.hasNextPage ? (
            <Button
              variant="outline"
              onPress={() => void productsQuery.fetchNextPage()}
              style={{ marginTop: 8, marginHorizontal: 4 }}
              testID="shop-load-more"
            >
              {t('shop_load_more')}
            </Button>
          ) : undefined
        }
        renderItem={({ item, index }) => (
          <View style={styles.cardWrap}>
            <ProductCard
              testID={`product-card-${index}`}
              product={item}
              inCart={cartByProduct.has(item.id)}
              onPress={() => setSelectedProduct(item)}
            />
          </View>
        )}
      />

      <ProductModal
        product={selectedProduct}
        visible={!!selectedProduct}
        onClose={() => {
          setSelectedProduct(null);
          setAddStatus(null);
        }}
        onAddToCart={(p, qty) => {
          void handleAddToCart(p, qty);
        }}
        inCart={selectedProduct ? cartByProduct.has(selectedProduct.id) : false}
        onViewCart={() => {
          setSelectedProduct(null);
          openCart();
        }}
        adding={addMutation.isPending}
        statusMessage={addStatus}
      />

      <CartFab
        cartCount={cart?.itemCount ?? cartItems.reduce((n, l) => n + l.quantity, 0)}
        onPress={openCart}
        style={embeddedInTabs ? undefined : styles.cartFabNoTabs}
      />

      <CartDrawer
        visible={cartOpen}
        onClose={() => setCartOpen(false)}
        items={cartItems}
        expiresAt={cart?.expiresAt}
        totalOverride={cart?.total}
        busy={updateMutation.isPending || removeMutation.isPending}
        // P7: poll `cartReservationJob` deja update pending → banner de cola.
        busyLabel={updateMutation.isPending ? t('cart_reservation_waiting') : null}
        loading={
          (cartQuery.isFetching || addMutation.isPending) && cartItems.length === 0
        }
        refreshing={cartQuery.isFetching && cartItems.length > 0}
        canCheckout={!isLoggedIn || Boolean(auth.emailVerified)}
        onExpired={() => {
          diag('cart', 'expired refetch', { expiresAt: cart?.expiresAt ?? null });
          void refetchCart();
        }}
        onUpdateQty={(id, qty) => {
          void updateMutation.mutateAsync({ cartItemId: id, quantity: qty }).catch((err) => {
            if (err instanceof ApiError && err.code === 'HUMAN_PASS_REQUIRED') {
              openHumanPass();
              return;
            }
            logError(err, 'shop.updateCartItem');
            Alert.alert(t('shop_cart'), userErrorMessage(err, 'cart_update_failed'));
            void refetchCart();
          });
        }}
        onRemove={(id) => {
          void removeMutation.mutateAsync(id).catch((err) => {
            logError(err, 'shop.removeFromCart');
            Alert.alert(t('shop_cart'), userErrorMessage(err, 'cart_remove_failed'));
            void refetchCart();
          });
        }}
        onCheckout={() => {
          if (!isLoggedIn) {
            onNavigate('login');
            return;
          }
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutTmModal
        visible={checkoutOpen}
        cart={cart ?? null}
        onClose={() => setCheckoutOpen(false)}
        onHumanPassRequired={openHumanPass}
        onPaySuccess={(pay) => {
          setTmPay(pay);
          setTmOpen(true);
        }}
        onOpenOrders={(highlightOrderNumber) => onNavigate('pedidos', { highlightOrderNumber })}
      />

      <TransfermovilPayModal
        visible={tmOpen}
        pay={tmPay}
        onClose={() => {
          setTmOpen(false);
          setTmPay(null);
        }}
        onPaid={() => {
          void clearActiveTmPay();
          handleTmPaid();
        }}
      />

      <HumanPassRenewModal
        visible={renewOpen}
        onClose={closeHumanPass}
        onRenewed={onHumanPassRenewed}
        message={renewMessage}
      />

      <CatalogFiltersSheet
        visible={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        value={catalogFilters}
        brandOptions={knownBrands}
        priceBounds={priceBounds}
        onApply={setCatalogFilters}
      />
    </SafeAreaView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  searchBar: {
    marginHorizontal: 4,
    marginVertical: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.foreground,
  },
  bannerError: {
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: colors.muted,
    borderWidth: 1,
    borderColor: colors.destructive,
    gap: 6,
  },
  bannerErrorText: { fontFamily: fonts.regular, fontSize: 12, color: colors.destructive },
  bannerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  retry: { fontFamily: fonts.semibold, fontSize: 12, color: colors.primary },
  listContent: {
    paddingBottom: BOTTOM_PILL_CONTENT_GAP + 24,
    paddingHorizontal: spacing.sm,
  },
  /** Sin tabs (browse anónimo / preview): FAB más bajo. Con tabs usa default BottomPill gap. */
  cartFabNoTabs: { bottom: 24 },
  row: { gap: 12 },
  cardWrap: { flex: 1, marginBottom: 16 },
  /** Banda Maytech (naranja como BottomPill), separada del header. */
  featuredBox: {
    backgroundColor: colors.accent,
    borderRadius: radius.xl,
    padding: spacing.md,
    marginTop: spacing.md,
    marginBottom: spacing.md,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  featuredTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.accentForeground,
  },
  featuredSub: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.accentForeground,
    opacity: 0.85,
    marginBottom: 4,
  },
  /** Cards tipo indicador de la pill: superficie `card` sobre naranja. */
  offerCard: {
    width: 160,
    borderRadius: 16,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  offerImageWrap: {
    width: '100%',
    height: 96,
    backgroundColor: colors.muted,
  },
  offerImage: { width: '100%', height: '100%' },
  offerBody: {
    padding: 10,
    gap: 2,
  },
  offerTag: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginBottom: 2,
  },
  offerTagText: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    color: colors.accentForeground,
  },
  offerTitle: {
    fontFamily: fonts.semibold,
    fontSize: 14,
    color: colors.foreground,
  },
  offerPrice: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.accent,
    marginTop: 2,
  },
  offerMeta: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.mutedForeground,
    marginTop: 2,
  },
  filtersRow: {
    gap: 8,
    paddingVertical: spacing.sm,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
  },
  chipTextActive: { color: colors.primaryForeground },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    paddingHorizontal: 4,
    gap: 8,
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  count: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
    flexShrink: 1,
  },
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.secondary,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  filterBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  sortText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
  },
  filterBtnTextActive: { color: colors.primaryForeground },
  empty: { alignItems: 'center', paddingVertical: 48, gap: 8 },
  emptyTitle: { fontFamily: fonts.medium, fontSize: 16, color: colors.foreground },
  emptyDesc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
});
}
