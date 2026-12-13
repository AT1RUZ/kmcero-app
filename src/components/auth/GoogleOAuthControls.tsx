import { useTheme } from '../../theme/ThemeProvider';
/**
 * Bloque UI de Google OAuth (divider + botón + flujo) — P10.1.
 * Montar solo si `isGoogleOAuthConfigured()` (flag + Client IDs de plataforma).
 */

import React, { useEffect, useState, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthContext';
import { navigateAfterAuth } from '../../auth/authNavigation';
import {
  extractGoogleTokens,
  isGoogleOAuthConfigured,
  useGoogleAuthRequest,
  type GoogleOAuthMode,
} from '../../auth/googleOAuth';
import { t } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { NavigateFn } from '../../navigation/types';
import { logError } from '../../telemetry/logger';
import type { ColorTokens } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { GoogleSignInButton } from './GoogleSignInButton';

type Props = {
  mode: GoogleOAuthMode;
  onNavigate: NavigateFn;
  submitting?: boolean;
  disabled?: boolean;
  onAuthError: (err: unknown) => void | Promise<void>;
};

export function GoogleOAuthControls({
  mode,
  onNavigate,
  submitting = false,
  disabled = false,
  onAuthError,
}: Props) {
  // Cinturón de seguridad: si alguien monta esto sin gate, no inicializar Google.
  if (!isGoogleOAuthConfigured()) {
    return null;
  }

  return (
    <GoogleOAuthControlsActive
      mode={mode}
      onNavigate={onNavigate}
      submitting={submitting}
      disabled={disabled}
      onAuthError={onAuthError}
    />
  );
}

function GoogleOAuthControlsActive({
  mode,
  onNavigate,
  submitting,
  disabled,
  onAuthError,
}: Required<Omit<Props, 'disabled' | 'submitting'>> & {
  submitting: boolean;
  disabled: boolean;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { loginWithGoogle } = useAuth();
  const [googleLoading, setGoogleLoading] = useState(false);
  const [googleRequest, googleResponse, promptGoogle] = useGoogleAuthRequest();

  useEffect(() => {
    if (!googleResponse) return;
    if (googleResponse.type !== 'success') {
      if (googleResponse.type === 'error') {
        logError(
          googleResponse.error ?? new Error('google_oauth_error'),
          mode === 'login' ? 'login.google' : 'register.google',
        );
        showMessageToast(
          t(mode === 'login' ? 'google_failed' : 'google_register_failed'),
          'error',
        );
      }
      return;
    }
    const tokens = extractGoogleTokens(googleResponse);
    if (!tokens) {
      showMessageToast(t('google_no_tokens'), 'error');
      return;
    }
    let cancelled = false;
    (async () => {
      setGoogleLoading(true);
      try {
        const res = await loginWithGoogle({
          credential: tokens.credential,
          accessToken: tokens.accessToken,
          mode,
        });
        if (!cancelled) navigateAfterAuth(onNavigate, res);
      } catch (err) {
        if (!cancelled) await onAuthError(err);
      } finally {
        if (!cancelled) setGoogleLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [googleResponse, loginWithGoogle, mode, onAuthError, onNavigate]);

  return (
    <>
      <View style={styles.divider}>
        <View style={styles.line} />
        <Text style={styles.or}>{t('common_or')}</Text>
        <View style={styles.line} />
      </View>

      <GoogleSignInButton
        mode={mode}
        loading={googleLoading}
        disabled={!googleRequest || submitting || disabled || googleLoading}
        onPress={() => {
          void promptGoogle();
        }}
      />
    </>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
});
}
