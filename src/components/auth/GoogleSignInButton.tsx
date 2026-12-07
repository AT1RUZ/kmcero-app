import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';

type Props = {
  mode?: 'login' | 'register';
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
};

/**
 * Botón Google OAuth (expo-auth-session → POST /api/auth/google).
 * TODO: Google Auth se implementará más adelante — hoy solo se monta si el feature está ON.
 */
export function GoogleSignInButton({
  mode = 'login',
  onPress,
  disabled,
  loading,
}: Props) {
  const label =
    mode === 'login' ? 'Iniciar sesión con Google' : 'Registrarse con Google';
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.btn,
        pressed && !isDisabled && { opacity: 0.9 },
        isDisabled && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={colors.foreground} />
      ) : (
        <>
          <View style={styles.logo}>
            <Text style={styles.g}>G</Text>
          </View>
          <Text style={styles.label}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    height: 40,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  disabled: { opacity: 0.5 },
  logo: {
    width: 18,
    height: 18,
    borderRadius: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  g: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#4285F4',
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.foreground,
  },
});
