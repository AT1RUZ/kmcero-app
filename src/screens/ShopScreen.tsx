import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  Pressable,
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
} from '../api/purchase';
import type { CatalogProduct } from '../api/shop';
import { resolveMediaUrl } from '../api/shop';
import type { ClientPayResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import {
  CatalogFiltersSheet,
  catalogFiltersActive,
  catalogFiltersCount,
  type CatalogFilterValues,
} from '../components/shop/CatalogFiltersSheet';
import { CatalogProductSkeleton } from '../components/shop/CatalogProductSkeleton';
import { CartDrawer } from '../components/shop/CartDrawer';
import { SupportFab } from '../components/shop/SupportFab';
import { HumanPassRenewModal } from '../components/shop/HumanPassRenewModal';
import { ProductCard } from '../components/shop/ProductCard';
import { ProductModal } from '../components/shop/ProductModal';
import { EmailVerificationBanner } from '../components/gates/EmailVerificationBanner';
import { ShopHeader } from '../components/shop/ShopHeader';
import { SortDropdown, type ShopSortBy } from '../components/shop/SortDropdown';
import { TransfermovilPayModal } from '../components/shop/TransfermovilPayModal';
import { Button } from '../components/ui/Button';
import { MediaImage } from '../components/ui/MediaImage';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { useHideOnScroll } from '../navigation/TabBarVisibility';
import { useTabSwipeLock } from '../navigation/TabSwipeContext';
import {
  flattenProductPages,
  useAddToCartMutation,
  useCatalogStoresQuery,
  useMyCartShopQuery,
  useProductQuery,
  useRemoveFromCartMutation,
  useShopBootstrapQuery,
  useShopProductsQuery,
  useUpdateCartItemMutation,
} from '../query/shopQueries';
import { t, userErrorMessage } from '../i18n';
import { showConfirmDialog, showErrorToast, showMessageToast } from '../lib/feedback';
import { diag, logError } from '../telemetry/logger';
import { BOTTOM_PILL_CONTENT_GAP, type ColorTokens, radius } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

const EMPTY_FILTERS: CatalogFilterValues = {
  categorySlugs: [],
  brands: [],
  ratings: [],
};
type Props = {
  onNavigate: NavigateFn;
  isLoggedIn?: boolean;
  params?: ScreenParams['shop'];
  /** Dentro de BuyerTabShell: FAB se eleva sobre el tab bar. */
  embeddedInTabs?: boolean;
  /** El `productId` de la ruta es de un solo uso: se avisa al padre para limpiarlo. */
  onProductIdConsumed?: () => void;
};

export function ShopScreen({
  onNavigate,
  isLoggedIn,
  params,
  embeddedInTabs,
  onProductIdConsumed,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const hideOnScroll = useHideOnScroll();
  const tabSwipeLock = useTabSwipeLock();
  const auth = useAuth();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<CatalogProduct | null>(null);
  const [deepLinkProductId, setDeepLinkProductId] = useState<string | null>(
    params?.productId ?? null,
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [tmPay, setTmPay] = useState<ClientPayResponse | null>(null);
  const [tmOpen, setTmOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [renewMessage, setRenewMessage] = useState<string | undefined>(undefined);
  const [sortBy, setSortBy] = useState<ShopSortBy>('featured');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [catalogFilters, setCatalogFilters] = useState<CatalogFilterValues>(EMPTY_FILTERS);
  const [featuredWidth, setFeaturedWidth] = useState(0);
  const featuredScrollX = useRef(new Animated.Value(0)).current;
  const featuredScrollRef = useRef<React.ElementRef<typeof Animated.ScrollView> | null>(null);
  const featuredIndexRef = useRef(0);
  const featuredPausedRef = useRef(false);

  // Si la tienda se desmonta a mitad de un toque en el carrusel, no dejar el
  // swipe entre pestañas bloqueado para la próxima visita.
  useEffect(() => () => tabSwipeLock.unlock(), [tabSwipeLock]);

  const bootstrap = useShopBootstrapQuery(true);
  const storesQuery = useCatalogStoresQuery(filtersOpen);
  const productsQuery = useShopProductsQuery({
    search,
    sortBy,
    categorySlugs: catalogFilters.categorySlugs,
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

  const paramsRef = useRef<ScreenParams['shop'] | undefined>(undefined);

  useEffect(() => {
    const productId = params?.productId?.trim();
    if (!productId || params === paramsRef.current) return;
    paramsRef.current = params;
    setDeepLinkProductId(productId);
    // Consumir la ruta: al cerrar el producto y volver a la tienda no debe reabrirse.
    onProductIdConsumed?.();
  }, [params, onProductIdConsumed]);

  useEffect(() => {
    if (deepProductQuery.data) {
      setSelectedProduct(deepProductQuery.data);
      setDeepLinkProductId(null);
      return;
    }
    if (deepProductQuery.isError && deepLinkProductId) {
      showMessageToast(t('shop_product_open_failed'), 'error');
      setDeepLinkProductId(null);
    }
  }, [deepProductQuery.data, deepProductQuery.isError, deepLinkProductId]);

  const featured = bootstrap.data?.featuredProducts ?? [];
  const categories = bootstrap.data?.categories ?? [];
  const priceBounds = bootstrap.data?.productPriceBounds ?? { min: 0, max: 0 };
  const { products, total } = useMemo(
    () => flattenProductPages(productsQuery.data?.pages),
    [productsQuery.data?.pages],
  );
  const filtersOn = catalogFiltersActive(catalogFilters);
  const filtersCount = catalogFiltersCount(catalogFilters);
  const cart = cartQuery.data;
  const cartItems = cart?.items ?? [];

  // Auto-avance del carrusel featured cada 5s (pausa mientras el usuario desliza).
  useEffect(() => {
    if (featured.length <= 1 || featuredWidth <= 0) return;
    const id = setInterval(() => {
      if (featuredPausedRef.current) return;
      const next = (featuredIndexRef.current + 1) % featured.length;
      featuredIndexRef.current = next;
      featuredScrollRef.current?.scrollTo({ x: next * featuredWidth, animated: true });
    }, 5000);
    return () => clearInterval(id);
  }, [featured.length, featuredWidth]);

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
    showMessageToast(t('human_pass_renewed_body'), 'success');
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
    showMessageToast(t('shop_paid_body'), 'success');
  }, [refetchCart]);

  const promptHumanPassForCart = useCallback(() => {
    setSelectedProduct(null);
    openHumanPass(t('cart_human_pass_needed_body'));
    showMessageToast(t('cart_human_pass_needed_body'), 'info');
  }, [openHumanPass]);

  const handleAddToCart = async (product: CatalogProduct, quantity: number) => {
    if (!isLoggedIn) {
      showConfirmDialog({
        title: t('shop_session'),
        message: t('shop_login_to_cart'),
        confirmLabel: t('enter'),
        testID: 'shop-login-to-cart',
        onConfirm: () => onNavigate('login'),
      });
      return;
    }
    if (!auth.emailVerified) {
      showConfirmDialog({
        title: t('email_title'),
        message: t('shop_verify_email_body'),
        confirmLabel: t('shop_verify_action'),
        testID: 'shop-verify-email',
        onConfirm: () => onNavigate('verificarEmail'),
      });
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
      showErrorToast(err, 'cart_add_failed');
      return;
    }

    const ac = new AbortController();
    try {
      // mutateAsync espera onSuccess (seed + invalidate/refetch myCart) antes de resolver.
      // Pasos internos (pi/cx/mutate/job) siguen en purchase.ts; no se muestran en UI.
      const res = await addMutation.mutateAsync({
        productId: product.id,
        quantity,
        signal: ac.signal,
      });
      setSelectedProduct(null);
      openCart();
      if (res.quantityCapped) showMessageToast(t('shop_qty_capped'), 'info');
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
        showConfirmDialog({
          title: t('shop_out_of_sync_title'),
          message: t('shop_out_of_sync_body'),
          confirmLabel: t('shop_renew_action'),
          cancelLabel: t('common_close'),
          testID: 'shop-out-of-sync',
          onConfirm: () => {
            setSelectedProduct(null);
            openHumanPass();
          },
        });
        return;
      }
      logError(err, 'shop.addToCart');
      const timeout =
        err instanceof ApiError &&
        err.code === 'NETWORK_ERROR' &&
        /tiempo de espera agotado/i.test(err.message);
      if (timeout) showMessageToast(t('cart_add_timeout'), 'error');
      else showErrorToast(err, 'cart_add_failed');
    } finally {
      ac.abort();
    }
  };

  const applySearch = () => setSearch(query.trim());

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ShopHeader
        onNavigate={onNavigate}
        isLoggedIn={isLoggedIn}
        cartCount={cart?.itemCount ?? cartItems.reduce((n, l) => n + l.quantity, 0)}
        onCartPress={openCart}
      />
      <EmailVerificationBanner onNavigate={onNavigate} />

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
        onScroll={hideOnScroll.onScroll}
        scrollEventThrottle={hideOnScroll.scrollEventThrottle}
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
                <View
                  style={styles.featuredCarousel}
                  onLayout={(e) => {
                    const w = Math.round(e.nativeEvent.layout.width);
                    if (w > 0 && w !== featuredWidth) setFeaturedWidth(w);
                  }}
                  onTouchStart={tabSwipeLock.lock}
                  onTouchEnd={tabSwipeLock.unlock}
                  onTouchCancel={tabSwipeLock.unlock}
                >
                  <Animated.ScrollView
                    ref={featuredScrollRef}
                    horizontal
                    pagingEnabled
                    showsHorizontalScrollIndicator={false}
                    decelerationRate="fast"
                    scrollEventThrottle={16}
                    onScroll={Animated.event(
                      [{ nativeEvent: { contentOffset: { x: featuredScrollX } } }],
                      {
                        useNativeDriver: false,
                        listener: (e: { nativeEvent: { contentOffset: { x: number } } }) => {
                          if (featuredWidth <= 0) return;
                          featuredIndexRef.current = Math.round(
                            e.nativeEvent.contentOffset.x / featuredWidth,
                          );
                        },
                      },
                    )}
                    onScrollBeginDrag={() => {
                      featuredPausedRef.current = true;
                    }}
                    onMomentumScrollEnd={() => {
                      featuredPausedRef.current = false;
                    }}
                    scrollEnabled={featured.length > 1 && featuredWidth > 0}
                    testID="featured-carousel"
                  >
                    {featured.map((p) => {
                      const imageUri = resolveMediaUrl(p.images[0]);
                      const inCart = cartByProduct.has(p.id);
                      return (
                        <View
                          key={p.id}
                          style={[
                            styles.offerSlide,
                            featuredWidth > 0 ? { width: featuredWidth } : null,
                          ]}
                        >
                          <Pressable
                            style={styles.offerCard}
                            onPress={() => setSelectedProduct(p)}
                            testID={`featured-card-${p.id}`}
                            accessibilityRole="button"
                            accessibilityLabel={p.title}
                          >
                            <MediaImage
                              uri={imageUri}
                              placeholder={require('../../assets/brand/placeholder2.webp')}
                              thumbnail
                              style={styles.offerImage}
                              resizeMode="cover"
                            />
                            <View style={styles.offerBody} pointerEvents="box-none">
                              {p.categoryName ? (
                                <View style={styles.offerTag}>
                                  <Text style={styles.offerTagText} numberOfLines={1}>
                                    {p.categoryName}
                                  </Text>
                                </View>
                              ) : null}
                              <Text style={styles.offerTitle} numberOfLines={2}>
                                {p.title}
                              </Text>
                              {typeof p.rating === 'number' ? (
                                <Text style={styles.offerMeta}>
                                  {t('shop_reviews_rating', {
                                    rating: p.rating.toFixed(1),
                                  })}
                                </Text>
                              ) : null}
                              <View style={styles.offerPriceRow}>
                                <Text style={styles.offerPrice}>
                                  ${p.price.toFixed(2)}
                                  <Text style={styles.offerPriceUnit}> USD</Text>
                                </Text>
                                <Pressable
                                  style={styles.offerViewChip}
                                  onPress={() => setSelectedProduct(p)}
                                  accessibilityRole="button"
                                  accessibilityLabel={t('shop_featured_view')}
                                  testID={`featured-view-${p.id}`}
                                >
                                  <Text style={styles.offerViewChipText}>
                                    {t('shop_featured_view')}
                                  </Text>
                                  <Ionicons
                                    name={inCart ? 'cart' : 'cart-outline'}
                                    size={16}
                                    color={colors.accentForeground}
                                  />
                                </Pressable>
                              </View>
                            </View>
                          </Pressable>
                        </View>
                      );
                    })}
                  </Animated.ScrollView>
                  {featured.length > 1 && featuredWidth > 0 ? (
                    <View style={styles.featuredDots} testID="featured-carousel-dots">
                      {featured.map((p, i) => (
                        <FeaturedDot
                          key={p.id}
                          index={i}
                          pageWidth={featuredWidth}
                          scrollX={featuredScrollX}
                          activeColor={colors.accent}
                        />
                      ))}
                    </View>
                  ) : null}
                </View>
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

            <View style={styles.toolbar}>
              <Text style={styles.count}>
                {t('shop_count', { shown: products.length, total })}
              </Text>
              <View style={styles.toolbarActions}>
                <Pressable
                  style={[styles.pillBtn, filtersOn && styles.pillBtnActive]}
                  onPress={() => setFiltersOpen(true)}
                  testID="shop-filters-open"
                  accessibilityLabel={
                    filtersOn
                      ? t('shop_filters_active_count', { n: filtersCount })
                      : t('shop_filters')
                  }
                >
                  <Ionicons
                    name="options-outline"
                    size={14}
                    color={filtersOn ? colors.accentForeground : colors.foreground}
                  />
                  <Text style={[styles.pillBtnText, filtersOn && styles.pillBtnTextActive]}>
                    {filtersOn
                      ? t('shop_filters_active_count', { n: filtersCount })
                      : t('shop_filters')}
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
        }}
        onAddToCart={(p, qty) => {
          void handleAddToCart(p, qty);
        }}
        // No tratar como inCart mientras add está pendiente: onSuccess siembra
        // myCart antes de que isPending pase a false (evitar «Ver carrito» prematuro).
        inCart={Boolean(
          selectedProduct &&
            cartByProduct.has(selectedProduct.id) &&
            !addMutation.isPending,
        )}
        onViewCart={() => {
          setSelectedProduct(null);
          openCart();
        }}
        adding={addMutation.isPending}
        onRequireLogin={() => {
          setSelectedProduct(null);
          onNavigate('login');
        }}
      />

      <SupportFab style={embeddedInTabs ? undefined : styles.supportFabNoTabs} />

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
            showErrorToast(err, 'cart_update_failed');
            void refetchCart();
          });
        }}
        onRemove={(id) => {
          void removeMutation.mutateAsync(id).catch((err) => {
            logError(err, 'shop.removeFromCart');
            showErrorToast(err, 'cart_remove_failed');
            void refetchCart();
          });
        }}
        onCheckout={() => {
          if (!isLoggedIn) {
            onNavigate('login');
            return;
          }
          setCartOpen(false);
          onNavigate('checkout');
        }}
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
        categoryOptions={categories.map((c) => ({
          slug: c.slug,
          name: c.name,
          productCount: c.productCount,
        }))}
        categoriesLoading={bootstrap.isLoading || bootstrap.isFetching}
        brandOptions={storesQuery.data ?? []}
        storesLoading={storesQuery.isLoading || storesQuery.isFetching}
        priceBounds={priceBounds}
        onApply={setCatalogFilters}
      />
    </SafeAreaView>
  );
}

const DOT_IDLE = 7;
const DOT_ACTIVE = 22;

/** Bolitas ligadas al scroll: se ensanchan en tiempo real al deslizar. */
function FeaturedDot({
  index,
  pageWidth,
  scrollX,
  activeColor,
}: {
  index: number;
  pageWidth: number;
  scrollX: Animated.Value;
  activeColor: string;
}) {
  const inputRange = [
    (index - 1) * pageWidth,
    index * pageWidth,
    (index + 1) * pageWidth,
  ];
  const width = scrollX.interpolate({
    inputRange,
    outputRange: [DOT_IDLE, DOT_ACTIVE, DOT_IDLE],
    extrapolate: 'clamp',
  });
  const opacity = scrollX.interpolate({
    inputRange,
    outputRange: [0.45, 1, 0.45],
    extrapolate: 'clamp',
  });
  const backgroundColor = scrollX.interpolate({
    inputRange,
    outputRange: ['#FFFFFF', activeColor, '#FFFFFF'],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      style={[
        stylesFeaturedDot.dot,
        {
          width,
          opacity,
          backgroundColor,
        },
      ]}
    />
  );
}

const stylesFeaturedDot = StyleSheet.create({
  dot: {
    height: DOT_IDLE,
    borderRadius: radius.full,
  },
});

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
  supportFabNoTabs: { bottom: 24 },
  row: { gap: 12 },
  cardWrap: { flex: 1, marginBottom: spacing.md },
  /** Fondo negro + borde Maytech fino. */
  featuredBox: {
    backgroundColor: '#121212',
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.accent,
    padding: spacing.lg,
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
    fontSize: 22,
    color: colors.accent,
  },
  featuredSub: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: 'rgba(255,255,255,0.85)',
    marginBottom: 6,
  },
  featuredCarousel: {
    marginTop: 4,
  },
  /** Página full-width; padding interno = espacio entre cards al deslizar. */
  offerSlide: {
    paddingHorizontal: 8,
  },
  /** Una card por “página” del carrusel. */
  offerCard: {
    height: 260,
    borderRadius: 18,
    backgroundColor: colors.muted,
    overflow: 'hidden',
  },
  offerImage: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
  },
  offerBody: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 14,
    gap: 4,
    /** Gris semitransparente (no total transparente). */
    backgroundColor: 'rgba(55,55,55,0.78)',
  },
  offerTag: {
    alignSelf: 'flex-start',
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  offerTagText: {
    fontFamily: fonts.semibold,
    fontSize: 10,
    color: colors.accentForeground,
  },
  offerTitle: {
    fontFamily: fonts.semibold,
    fontSize: 16,
    color: '#FFFFFF',
    lineHeight: 21,
  },
  offerPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 6,
  },
  offerPrice: {
    fontFamily: fonts.bold,
    fontSize: 18,
    color: colors.accent,
    flexShrink: 1,
  },
  offerPriceUnit: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: 'rgba(255,255,255,0.75)',
  },
  offerMeta: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: 'rgba(255,255,255,0.8)',
  },
  offerViewChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
    flexShrink: 0,
  },
  offerViewChipText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.accentForeground,
  },
  featuredDots: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingTop: 12,
    paddingBottom: 2,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
    marginTop: spacing.xs,
    paddingHorizontal: 4,
    gap: 8,
  },
  toolbarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  count: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
    flexShrink: 1,
  },
  /** Misma familia visual que BottomPill (naranja activo). */
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pillBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  pillBtnText: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
  },
  pillBtnTextActive: { color: colors.accentForeground, fontFamily: fonts.semibold },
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
