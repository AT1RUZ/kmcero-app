import React, { useCallback, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { APP_ENV } from '../api/config';
import { ApiError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import {
  authErrorMessage,
  banParamsFromError,
  navigateAfterAuth,
  shouldReloadCaptcha,
} from '../auth/authNavigation';
import { isGoogleOAuthConfigured } from '../auth/googleOAuth';
import { AuthPageShell } from '../components/auth/AuthPageShell';
import { GoogleOAuthControls } from '../components/auth/GoogleOAuthControls';
import { SvgCaptchaBox } from '../components/auth/SvgCaptchaBox';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { useCaptcha } from '../hooks/useCaptcha';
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
  /** Evita doble onPress antes de que `submitting` deshabilite el botón. */
  const submittingRef = useRef(false);

  const captcha = useCaptcha('login', true);
  // TODO: Google Auth se implementará más adelante (flag EXPO_PUBLIC_ENABLE_GOOGLE_AUTH).
  const googleConfigured = isGoogleOAuthConfigured();

  const handleAuthError = useCallback(
    async (err: unknown) => {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
        onNavigate('cuentaSuspendida', banParamsFromError(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        onNavigate('verificarEmail');
        return;
      }
      Alert.alert(t('login_failed'), authErrorMessage(err));
      if (shouldReloadCaptcha(err)) await captcha.reload();
    },
    [captcha.reload, onNavigate],
  );

  const onSubmit = async () => {
    if (submittingRef.current || captcha.loading) return;
    if (!email.trim() || !password || !captcha.captchaId || !captcha.captchaAnswer.trim()) {
      diag('login', 'blocked local', {
        hasEmail: Boolean(email.trim()),
        hasPassword: Boolean(password),
        hasCaptchaId: Boolean(captcha.captchaId),
        hasAnswer: Boolean(captcha.captchaAnswer.trim()),
        captchaLoading: captcha.loading,
        captchaIdPrefix: captcha.captchaId ? captcha.captchaId.slice(0, 8) : '',
      });
      Alert.alert(t('fields_required'), t('login_required_fields'));
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    try {
      // Snapshot al pulsar (mismo id/answer que valida el bloqueo local).
      const res = await login({
        email: email.trim(),
        password,
        svgCaptchaId: captcha.captchaId,
        svgCaptchaAnswer: captcha.captchaAnswer.trim(),
      });
      navigateAfterAuth(onNavigate, res);
    } catch (err) {
      await handleAuthError(err);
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

          <View style={styles.captchaBlock}>
            <Label>{t('captcha_label')}</Label>
            <SvgCaptchaBox
              svg={captcha.captchaSvg}
              loading={captcha.loading}
              onRefresh={() => void captcha.reload()}
            />
            <Input
              value={captcha.captchaAnswer}
              onChangeText={captcha.setCaptchaAnswer}
              placeholder={t('captcha_placeholder')}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              textContentType="oneTimeCode"
              spellCheck={false}
              // Android: evita mayúscula automática / teclado “inteligente” que altera el captcha.
              keyboardType="visible-password"
              importantForAutofill="no"
              editable={!submitting && !captcha.loading}
              testID="login-captcha-input"
            />
            {captcha.devAnswer && APP_ENV !== 'production' ? (
              <View style={styles.devRow}>
                <Text style={styles.devHint}>{t('login_dev_answer')}</Text>
                <Text style={styles.devHint} testID="login-captcha-dev-answer">
                  {captcha.devAnswer}
                </Text>
              </View>
            ) : null}
          </View>
        </CardContent>

        <CardFooter>
          <Button
            onPress={() => void onSubmit()}
            loading={submitting}
            disabled={submitting || captcha.loading || !captcha.captchaId}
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
  captchaBlock: { gap: 8 },
  devRow: { flexDirection: 'row', gap: 6 },
  devHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.mutedForeground,
  },
  footerPrompt: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  link: { color: colors.accent, fontFamily: fonts.semibold },
});
