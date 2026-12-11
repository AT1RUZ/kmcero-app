import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import {
  authErrorMessage,
  banParamsFromError,
  navigateAfterAuth,
} from '../auth/authNavigation';
import { isGoogleOAuthConfigured } from '../auth/googleOAuth';
import { AuthPageShell } from '../components/auth/AuthPageShell';
import {
  CaptchaVerifyModal,
  type CaptchaVerifyPayload,
} from '../components/auth/CaptchaVerifyModal';
import { GoogleOAuthControls } from '../components/auth/GoogleOAuthControls';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { t } from '../i18n';
import { NavigateFn } from '../navigation/types';
import { diag } from '../telemetry/logger';
import { colors } from '../theme/colors';
import { fonts } from '../theme/typography';

type Props = { onNavigate: NavigateFn };

export function LoginScreen({ onNavigate }: Props) {
  const { login } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [captchaOpen, setCaptchaOpen] = useState(false);
  /** Evita doble onPress antes de que `submitting` deshabilite el botón. */
  const submittingRef = useRef(false);

  // P10.1: UI Google solo si flag + Client IDs de plataforma.
  const googleConfigured = isGoogleOAuthConfigured();

  const handleAuthError = useCallback(
    async (err: unknown) => {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
        setCaptchaOpen(false);
        onNavigate('cuentaSuspendida', banParamsFromError(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setCaptchaOpen(false);
        onNavigate('verificarEmail');
        return;
      }
      Alert.alert(t('login_failed'), authErrorMessage(err));
      // Reload de captcha: CaptchaVerifyModal (shouldReloadCaptcha).
    },
    [onNavigate],
  );

  /** Validación local sin captcha → abre modal (P1.5). */
  const onSubmit = () => {
    if (submittingRef.current) return;
    if (!email.trim() || !password) {
      diag('login', 'blocked local', {
        hasEmail: Boolean(email.trim()),
        hasPassword: Boolean(password),
      });
      Alert.alert(t('fields_required'), t('login_required_fields'));
      return;
    }
    setCaptchaOpen(true);
  };

  const onCaptchaConfirm = async (payload: CaptchaVerifyPayload) => {
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await login({
        email: email.trim(),
        password,
        svgCaptchaId: payload.svgCaptchaId,
        svgCaptchaAnswer: payload.svgCaptchaAnswer,
      });
      setCaptchaOpen(false);
      navigateAfterAuth(onNavigate, res);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      brandingTagline={t('login_tagline')}
      footerText={t('auth_footer')}
      onBack={() => onNavigate('shop')}
    >
      <Card>
        <CardHeader>
          <Text style={styles.title}>{t('login_welcome')}</Text>
          <Text style={styles.desc}>{t('login_desc')}</Text>
        </CardHeader>

        <CardContent>
          <View>
            <Label>{t('login_email')}</Label>
            <Input
              value={email}
              onChangeText={setEmail}
              placeholder={t('email_placeholder')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              editable={!submitting}
              testID="login-email"
            />
          </View>

          <View>
            <View style={styles.passwordRow}>
              <Label style={{ marginBottom: 0 }}>{t('login_password')}</Label>
              <Pressable onPress={() => onNavigate('recuperar')} testID="login-forgot">
                <Text style={styles.forgot}>{t('login_forgot')}</Text>
              </Pressable>
            </View>
            <Input
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoComplete="password"
              editable={!submitting}
              testID="login-password"
              rightElement={
                <Pressable
                  onPress={() => setShowPassword((v) => !v)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={t('login_password')}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.mutedForeground}
                  />
                </Pressable>
              }
            />
          </View>
        </CardContent>

        <CardFooter>
          <Button
            onPress={onSubmit}
            loading={submitting}
            disabled={submitting}
            testID="login-submit"
          >
            {t('login_submit')}
          </Button>

          {googleConfigured ? (
            <GoogleOAuthControls
              mode="login"
              onNavigate={onNavigate}
              submitting={submitting}
              onAuthError={handleAuthError}
            />
          ) : null}

          <Text style={styles.footerPrompt}>
            {t('login_no_account')}{' '}
            <Text
              style={styles.link}
              onPress={() => onNavigate('registro')}
              testID="login-register-link"
            >
              {t('login_register_link')}
            </Text>
          </Text>
        </CardFooter>
      </Card>

      <CaptchaVerifyModal
        visible={captchaOpen}
        purpose="login"
        onClose={() => setCaptchaOpen(false)}
        onConfirm={onCaptchaConfirm}
        onError={handleAuthError}
        testIDPrefix="login-captcha-modal"
      />
    </AuthPageShell>
  );
}

const styles = StyleSheet.create({
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.foreground,
    textAlign: 'center',
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  forgot: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.accent,
  },
  footerPrompt: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  link: { color: colors.accent, fontFamily: fonts.semibold },
});
