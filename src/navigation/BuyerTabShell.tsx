import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { BuyerSessionGates } from '../components/gates/BuyerSessionGates';
import { BottomPill } from '../components/navigation/BottomPill';
import { AccountScreen } from '../screens/AccountScreen';
import { OrdersScreen } from '../screens/OrdersScreen';
import { ShopScreen } from '../screens/ShopScreen';
import { t } from '../i18n';
import { useLocale } from '../i18n/LocaleProvider';
import { useTheme } from '../theme/ThemeProvider';
import { TabBarVisibilityProvider, useTabBarVisibility } from './TabBarVisibility';
import { TabSwipeLockProvider } from './TabSwipeContext';
import { hidesTabBar } from './cuentaHub';
import {
  adjacentTab,
  swipeDirectionFromGesture,
  type SwipeDirection,
} from './tabSwipe';
import type { BuyerTab, NavigateFn, ScreenParams } from './types';

export type { BuyerTab };

type Props = {
  activeTab: BuyerTab;
  onNavigate: NavigateFn;
  shopParams?: ScreenParams['shop'];
  pedidosParams?: ScreenParams['pedidos'];
  cuentaParams?: ScreenParams['cuenta'];
};

export function BuyerTabShell(props: Props) {
  return (
    <TabBarVisibilityProvider>
      <BuyerTabShellContent {...props} />
    </TabBarVisibilityProvider>
  );
}

function BuyerTabShellContent({
  activeTab,
  onNavigate,
  shopParams: shopParamsProp,
  pedidosParams: pedidosParamsProp,
  cuentaParams: cuentaParamsProp,
}: Props) {
  const { colors } = useTheme();
  const { locale } = useLocale(); // re-render + labels al cambiar idioma
  const { translateY, reset } = useTabBarVisibility();

  // Al cambiar de tab la pill vuelve a mostrarse (Fase F).
  useEffect(() => {
    reset();
  }, [activeTab, reset]);

  // Conservar params al cambiar de tab (App solo pasa params del screen activo).
  const [shopParams, setShopParams] = useState(shopParamsProp);
  const [pedidosParams, setPedidosParams] = useState(pedidosParamsProp);
  const [cuentaParams, setCuentaParams] = useState(cuentaParamsProp);
  useEffect(() => {
    if (shopParamsProp !== undefined) setShopParams(shopParamsProp);
  }, [shopParamsProp]);
  useEffect(() => {
    if (pedidosParamsProp !== undefined) setPedidosParams(pedidosParamsProp);
  }, [pedidosParamsProp]);
  // En tab cuenta: sincronizar también `undefined` para volver al hub (cerrar section).
  useEffect(() => {
    if (activeTab !== 'cuenta') return;
    setCuentaParams(cuentaParamsProp);
  }, [activeTab, cuentaParamsProp]);

  /**
   * En las pantallas hijas del hub «Más» (perfil, direcciones, soporte,
   * comentarios, configuración…) la pill no cumple función: todas tienen su
   * propio botón atrás. Se oculta mientras haya una `section` abierta.
   */
  const sectionOpen = hidesTabBar(activeTab, cuentaParams?.section);

  // Si se ocultó la pill por scroll y luego se abre/cierra una hija, al volver
  // debe aparecer visible (no heredar el translateY oculto).
  useEffect(() => {
    reset();
  }, [sectionOpen, reset]);

  const goTab = (tab: BuyerTab) => {
    if (tab === activeTab) {
      // Re-tap Más → hub (cierra pantalla hija).
      if (tab === 'cuenta' && cuentaParams?.section) onNavigate('cuenta');
      return;
    }
    if (tab === 'shop') onNavigate('shop', shopParams);
    else if (tab === 'pedidos') onNavigate('pedidos', pedidosParams);
    else onNavigate('cuenta', cuentaParams);
  };

  // Swipe horizontal entre Tienda → Pedidos → Más (solo en las pantallas raíz
  // de cada tab; en hijas de Más o detalle de pedido se desactiva para no salir
  // sin querer de un formulario/detalle). El carrusel featured de la tienda avisa
  // por contexto para conservar su scroll horizontal.
  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const orderDetailOpen =
    activeTab === 'pedidos' && Boolean(pedidosParams?.orderId?.trim());
  const canSwipeRef = useRef(false);
  canSwipeRef.current = !sectionOpen && !orderDetailOpen;
  const swipeLockedRef = useRef(false);
  const pendingDirectionRef = useRef<SwipeDirection | null>(null);
  const goTabRef = useRef(goTab);
  goTabRef.current = goTab;
  const lockSwipe = useCallback(() => {
    swipeLockedRef.current = true;
  }, []);
  const unlockSwipe = useCallback(() => {
    swipeLockedRef.current = false;
  }, []);
  useEffect(() => {
    swipeLockedRef.current = false;
    pendingDirectionRef.current = null;
  }, [activeTab]);

  const swipeResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) => {
          if (!canSwipeRef.current || swipeLockedRef.current) return false;
          const direction = swipeDirectionFromGesture(
            gesture.dx,
            gesture.dy,
            gesture.vx,
          );
          if (!direction) return false;
          pendingDirectionRef.current = direction;
          return true;
        },
        onPanResponderTerminationRequest: () => false,
        onPanResponderRelease: (_evt, gesture) => {
          const pending = pendingDirectionRef.current;
          pendingDirectionRef.current = null;
          if (!canSwipeRef.current || swipeLockedRef.current) return;
          const direction =
            swipeDirectionFromGesture(gesture.dx, gesture.dy, gesture.vx) ?? pending;
          if (!direction) return;
          const next = adjacentTab(activeTabRef.current, direction);
          if (next) goTabRef.current(next);
        },
        onPanResponderTerminate: () => {
          pendingDirectionRef.current = null;
        },
      }),
    [],
  );

  /**
   * El `productId` que llega por notificación/deep link se abre una sola vez.
   * Se limpia del estado local y de la ruta de App para que al volver a la
   * tienda desde otra pestaña no se reabra el modal.
   */
  const consumeShopProductId = useCallback(() => {
    setShopParams((prev) => {
      if (!prev?.productId) return prev;
      const { productId: _productId, ...rest } = prev;
      return Object.keys(rest).length > 0 ? rest : undefined;
    });
    onNavigate('shop');
  }, [onNavigate]);

  const pillItems = useMemo(
    () => [
      {
        tab: 'shop' as const,
        label: t('tab_shop'),
        testID: 'tab-shop',
        icon: 'storefront-outline' as const,
      },
      {
        tab: 'pedidos' as const,
        label: t('tab_orders'),
        testID: 'tab-orders',
        icon: 'receipt-outline' as const,
      },
      {
        tab: 'cuenta' as const,
        label: t('tab_more'),
        testID: 'tab-more',
        icon: 'menu-outline' as const,
      },
    ],
    [locale],
  );

  return (
    <View
      style={[styles.root, { backgroundColor: colors.background }]}
      testID="buyer-tab-shell"
    >
      {/* P5: CI bloqueante → cola announcements. Banner email va bajo ShopHeader en cada tab. */}
      <BuyerSessionGates />
      <View style={styles.content} {...swipeResponder.panHandlers}>
        <TabSwipeLockProvider lock={lockSwipe} unlock={unlockSwipe}>
          {activeTab === 'shop' ? (
            <ShopScreen
              onNavigate={onNavigate}
              isLoggedIn
              params={shopParams}
              embeddedInTabs
              onProductIdConsumed={consumeShopProductId}
            />
          ) : null}
          {activeTab === 'pedidos' ? (
            <OrdersScreen
              onNavigate={onNavigate}
              params={pedidosParams}
              embeddedInTabs
            />
          ) : null}
          {activeTab === 'cuenta' ? (
            <AccountScreen
              onNavigate={onNavigate}
              params={cuentaParams}
              embeddedInTabs
            />
          ) : null}
        </TabSwipeLockProvider>
      </View>

      {sectionOpen ? null : (
        <BottomPill
          key={locale}
          items={pillItems}
          activeTab={activeTab}
          onSelect={goTab}
          translateY={translateY}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
});
