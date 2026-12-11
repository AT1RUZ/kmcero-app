import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthContext';
import { BuyerSessionGates } from '../components/gates/BuyerSessionGates';
import { AccountTabIcon } from '../components/shop/AccountTabIcon';
import { AccountScreen } from '../screens/AccountScreen';
import { OrdersScreen } from '../screens/OrdersScreen';
import { ShopScreen } from '../screens/ShopScreen';
import { t } from '../i18n';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';
import type { NavigateFn, ScreenParams } from './types';

/** Tabs buyer autenticado (P2.1). Detalle pedido (P8): `pedidos.orderId`. */
export type BuyerTab = 'shop' | 'pedidos' | 'cuenta';

type Props = {
  activeTab: BuyerTab;
  onNavigate: NavigateFn;
  shopParams?: ScreenParams['shop'];
  pedidosParams?: ScreenParams['pedidos'];
  cuentaParams?: ScreenParams['cuenta'];
};

export function BuyerTabShell({
  activeTab,
  onNavigate,
  shopParams: shopParamsProp,
  pedidosParams: pedidosParamsProp,
  cuentaParams: cuentaParamsProp,
}: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user } = useAuth();
  const avatarUrl =
    typeof user?.avatar === 'string' && user.avatar.trim() ? user.avatar.trim() : null;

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

  return (
    <View
      style={[styles.root, { backgroundColor: colors.background }]}
      testID="buyer-tab-shell"
    >
      {/* P5: CI bloqueante → banner email → cola announcements (orden web). */}
      <BuyerSessionGates onNavigate={onNavigate} />
      <View style={styles.content}>
        {activeTab === 'shop' ? (
          <ShopScreen
            onNavigate={onNavigate}
            isLoggedIn
            params={shopParams}
            embeddedInTabs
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
      </View>

      <View
        style={[
          styles.tabBar,
          {
            paddingBottom: Math.max(insets.bottom, 8),
            borderTopColor: colors.border,
            backgroundColor: colors.card,
          },
        ]}
        testID="buyer-tab-bar"
      >
        <TabButton
          active={activeTab === 'shop'}
          label={t('tab_shop')}
          activeColor={colors.accent}
          inactiveColor={colors.mutedForeground}
          onPress={() => goTab('shop')}
          testID="tab-shop"
          icon={({ color, size }) => (
            <Ionicons name="storefront-outline" size={size} color={color} />
          )}
        />
        <TabButton
          active={activeTab === 'pedidos'}
          label={t('tab_orders')}
          activeColor={colors.accent}
          inactiveColor={colors.mutedForeground}
          onPress={() => goTab('pedidos')}
          testID="tab-orders"
          icon={({ color, size }) => (
            <Ionicons name="receipt-outline" size={size} color={color} />
          )}
        />
        <TabButton
          active={activeTab === 'cuenta'}
          label={t('tab_more')}
          activeColor={colors.accent}
          inactiveColor={colors.mutedForeground}
          onPress={() => goTab('cuenta')}
          testID="tab-more"
          icon={({ color, size }) => (
            <AccountTabIcon avatarUrl={avatarUrl} color={color} size={size} />
          )}
        />
      </View>
    </View>
  );
}

function TabButton({
  active,
  label,
  onPress,
  icon,
  testID,
  activeColor,
  inactiveColor,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  icon: (p: { color: string; size: number }) => React.ReactNode;
  testID: string;
  activeColor: string;
  inactiveColor: string;
}) {
  const color = active ? activeColor : inactiveColor;
  return (
    <Pressable
      onPress={onPress}
      style={styles.tabBtn}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={label}
      testID={testID}
    >
      {icon({ color, size: 24 })}
      <Text style={[styles.tabLabel, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    paddingHorizontal: spacing.sm,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    minHeight: 48,
  },
  tabLabel: {
    fontFamily: fonts.medium,
    fontSize: 11,
  },
});
