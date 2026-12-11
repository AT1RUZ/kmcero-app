import { useTheme } from '../../theme/ThemeProvider';
import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';

type Props = {
  mode?: 'login' | 'register';
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
};

/**
 * Botón Google OAuth (expo-auth-session → POST /api/auth/google).
 * Solo se monta si `isGoogleOAuthConfigured()` (P10.1).
 */
export function GoogleSignInButton({
  mode = 'login',
  onPress,
  disabled,
  loading,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const label = mode === 'login' ? t('google_login') : t('google_register');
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

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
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
}
