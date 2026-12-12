import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import { BOTTOM_PILL_CONTENT_GAP, radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

/**
 * FAB del carrito — flota arriba-derecha del BottomPill.
 *
 * Cableado shell (App.tsx / tabs):
 * ```tsx
 * <CartFab
 *   cartCount={itemCount}
 *   onPress={() => setCartOpen(true)}
 *   style={{ bottom: tabBarHeight + 12 }} // si el offset default no basta
 * />
 * ```
 * Por defecto `bottom` asume pill flotante 64 + inset. Sin tabs (preview en
 * ShopScreen) puedes bajar el offset vía `style={{ bottom: 24 }}`.
 */
export type CartFabProps = {
  cartCount: number;
  onPress: () => void;
  /** Sobrescribe posición/tamaño; el default ya es absolute bottom-right. */
  style?: StyleProp<ViewStyle>;
};

export function CartFab({ cartCount, onPress, style }: CartFabProps) {
  const { colors } = useTheme();
  const badgeLabel =
    cartCount > 99 ? '99+' : cartCount > 0 ? String(cartCount) : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.fab,
        {
          backgroundColor: colors.primary,
          shadowColor: colors.black,
        },
        pressed && styles.fabPressed,
        style,
      ]}
      accessibilityRole="button"
      accessibilityLabel={
        cartCount > 0
          ? t('cart_fab_a11y_with_count', { count: String(cartCount) })
          : t('cart_fab_a11y')
      }
      testID="cart-fab"
    >
      <Ionicons name="cart-outline" size={24} color={colors.primaryForeground} />
      {badgeLabel ? (
        <View
          style={[
            styles.badge,
            {
              backgroundColor: colors.accent,
              borderColor: colors.primary,
            },
          ]}
          testID="cart-fab-badge"
        >
          <Text style={[styles.badgeText, { color: colors.white }]}>{badgeLabel}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const FAB_SIZE = 56;

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: spacing.lg,
    /** Espacio típico sobre BottomPill flotante (64 + inset + gap). */
    bottom: BOTTOM_PILL_CONTENT_GAP,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    zIndex: 20,
  },
  fabPressed: { opacity: 0.88 },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 20,
    height: 20,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    lineHeight: 12,
  },
});
