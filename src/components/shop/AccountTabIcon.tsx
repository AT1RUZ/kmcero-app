import React from 'react';
import {
  Image,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mediaImageSource } from '../../api/media';
import { useTheme } from '../../theme/ThemeProvider';

/**
 * Icono de cuenta reutilizable (tab «Más» / header residual).
 * Avatar si hay foto; si no, `person-outline` en círculo (paridad web top-bar).
 *
 * Cableado tab shell:
 * ```tsx
 * tabBarIcon: ({ color, size }) => (
 *   <AccountTabIcon avatarUrl={user?.avatar} color={color} size={size} />
 * )
 * ```
 */
export type AccountTabIconProps = {
  /** URL de avatar; vacío/null → icono User en círculo. */
  avatarUrl?: string | null;
  /** Diámetro del círculo (default 28). */
  size?: number;
  /** Color del icono / borde cuando no hay foto (default mutedForeground). */
  color?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function AccountTabIcon({
  avatarUrl,
  size = 28,
  color,
  style,
  testID = 'account-tab-icon',
}: AccountTabIconProps) {
  const { colors } = useTheme();
  const resolvedColor = color ?? colors.mutedForeground;
  const trimmed =
    typeof avatarUrl === 'string' && avatarUrl.trim() ? avatarUrl.trim() : null;
  const iconSize = Math.round(size * 0.55);

  if (trimmed) {
    return (
      <View
        style={[
          styles.circle,
          { width: size, height: size, borderRadius: size / 2 },
          style,
        ]}
        testID={testID}
      >
        <Image
          source={mediaImageSource(trimmed)}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          accessibilityIgnoresInvertColors
        />
      </View>
    );
  }

  return (
    <View
      style={[
        styles.circle,
        styles.placeholder,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: resolvedColor,
        },
        style,
      ]}
      testID={testID}
    >
      <Ionicons name="person-outline" size={iconSize} color={resolvedColor} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  placeholder: {
    borderWidth: StyleSheet.hairlineWidth * 2,
    backgroundColor: 'transparent',
  },
});
