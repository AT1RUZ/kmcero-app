import React, { useMemo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../auth/AuthContext';
import { NotificationBell } from '../account/NotificationBell';
import { t } from '../../i18n';
import type { ColorTokens } from '../../theme/colors';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { NavigateFn } from '../../navigation/types';

/**
 * Header de tienda: marca + login/carrito (+ campana a la derecha del carrito si hay sesión).
 * Pedidos / logout viven en tabs; soporte Telegram en SupportFab.
 */
type Props = {
  onNavigate: NavigateFn;
  /** Si hay sesión local, oculta el CTA de login. */
  isLoggedIn?: boolean;
  cartCount?: number;
  onCartPress?: () => void;
};

export function ShopHeader({
  onNavigate,
  isLoggedIn,
  cartCount = 0,
  onCartPress,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { hasToken, status } = useAuth();
  const loggedIn = isLoggedIn ?? (hasToken && status === 'authenticated');
  const badgeLabel =
    cartCount > 99 ? '99+' : cartCount > 0 ? String(cartCount) : null;

  return (
    <View style={styles.header}>
      <Pressable
        style={styles.brand}
        onPress={() => onNavigate('shop')}
        accessibilityRole="button"
        accessibilityLabel={t('header_brand_a11y')}
        testID="shop-header-brand"
      >
        <Image
          source={require('../../../assets/brand/km-cero-logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
        <View>
          <Text style={styles.brandName}>
            KM CER<Text style={styles.accent}>O</Text>
          </Text>
          <Text style={styles.tagline}>{t('header_tagline')}</Text>
        </View>
      </Pressable>

      <View style={styles.actions}>
        {!loggedIn ? (
          <Pressable
            style={styles.loginBtn}
            onPress={() => onNavigate('login')}
            testID="shop-header-login"
            accessibilityRole="button"
            accessibilityLabel={t('login_action')}
          >
            <Text style={styles.loginText}>{t('login_action')}</Text>
          </Pressable>
        ) : null}

        {onCartPress ? (
          <Pressable
            onPress={onCartPress}
            style={({ pressed }) => [styles.cartBtn, pressed && styles.cartPressed]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={
              cartCount > 0
                ? t('cart_fab_a11y_with_count', { count: String(cartCount) })
                : t('cart_fab_a11y')
            }
            testID="shop-header-cart"
          >
            <Ionicons name="cart-outline" size={22} color={colors.foreground} />
            {badgeLabel ? (
              <View style={styles.cartBadge} testID="shop-header-cart-badge">
                <Text style={styles.cartBadgeText}>{badgeLabel}</Text>
              </View>
            ) : null}
          </Pressable>
        ) : null}

        {loggedIn ? <NotificationBell onNavigate={onNavigate} /> : null}
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    header: {
      height: 60,
      paddingHorizontal: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      backgroundColor: colors.card,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
    logo: { width: 40, height: 40 },
    brandName: {
      fontFamily: fonts.brand,
      fontSize: 14,
      fontWeight: '700',
      color: colors.foreground,
    },
    accent: { color: colors.accent, fontWeight: '800' },
    tagline: {
      fontFamily: fonts.brand,
      fontSize: 10,
      color: colors.foreground,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      flexShrink: 0,
    },
    loginBtn: {
      backgroundColor: colors.primary,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: radius.md,
    },
    loginText: {
      fontFamily: fonts.semibold,
      fontSize: 12,
      color: colors.primaryForeground,
    },
    cartBtn: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    cartPressed: { opacity: 0.7 },
    cartBadge: {
      position: 'absolute',
      top: 2,
      right: 0,
      minWidth: 18,
      height: 18,
      borderRadius: radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 4,
      backgroundColor: colors.accent,
    },
    cartBadgeText: {
      fontFamily: fonts.bold,
      fontSize: 10,
      lineHeight: 12,
      color: colors.accentForeground,
      fontWeight: '700',
    },
  });
}
