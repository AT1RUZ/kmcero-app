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
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

/**
 * FAB del carrito — flota arriba-derecha del bottom tab bar.
 *
 * Cableado shell (App.tsx / tabs):
 * ```tsx
 * <CartFab
 *   cartCount={itemCount}
 *   onPress={() => setCartOpen(true)}
 *   style={{ bottom: tabBarHeight + 12 }} // si el offset default no basta
 * />
 * ```
 * Por defecto `bottom: 72` asume tab bar ~56 + margen. Sin tabs (preview en
 * ShopScreen) puedes bajar el offset vía `style={{ bottom: 24 }}`.
 */
export type CartFabProps = {
  cartCount: number;
  onPress: () => void;
  /** Sobrescribe posición/tamaño; el default ya es absolute bottom-right. */
  style?: StyleProp<ViewStyle>;
};

export function CartFab({ cartCount, onPress, style }: CartFabProps) {
  const badgeLabel =
    cartCount > 99 ? '99+' : cartCount > 0 ? String(cartCount) : null;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.fab, pressed && styles.fabPressed, style]}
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
        <View style={styles.badge} testID="cart-fab-badge">
          <Text style={styles.badgeText}>{badgeLabel}</Text>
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
    /** Espacio típico sobre bottom tabs (altura ~49–56 + margen). */
    bottom: 72,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: colors.black,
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
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.white,
    lineHeight: 12,
  },
});
