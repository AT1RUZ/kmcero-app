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
 * FAB del carrito — misma familia visual que BottomPill (naranja, sombra, badge tipo indicador).
 *
 * Flota arriba-derecha del nav. Por defecto `bottom` asume pill 64 + inset.
 * Sin tabs: `style={{ bottom: 24 }}`.
 */
export type CartFabProps = {
  cartCount: number;
  onPress: () => void;
  /** Sobrescribe posición/tamaño; el default ya es absolute bottom-right. */
  style?: StyleProp<ViewStyle>;
};

/** Altura del indicador de la pill (48) + margen → círculo tocable alineado al nav. */
const FAB_SIZE = 56;
const BADGE_SIZE = 22;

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
          backgroundColor: colors.accent,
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
      <Ionicons name="cart-outline" size={24} color={colors.accentForeground} />
      {badgeLabel ? (
        <View
          style={[
            styles.badge,
            {
              backgroundColor: colors.card,
              borderColor: colors.accent,
            },
          ]}
          testID="cart-fab-badge"
        >
          <Text style={[styles.badgeText, { color: colors.foreground }]}>{badgeLabel}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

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
    /** Misma sombra que BottomPill. */
    elevation: 6,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    zIndex: 20,
  },
  fabPressed: { opacity: 0.88, transform: [{ scale: 0.96 }] },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: BADGE_SIZE,
    height: BADGE_SIZE,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
    borderWidth: 2,
    /** Como el indicador `card` sobre la pill naranja. */
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  badgeText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
  },
});
