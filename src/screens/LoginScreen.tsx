import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ApiError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import {
  authErrorMessage,
  banParamsFromError,
  navigateAfterAuth,
  shouldCloseCaptchaModalOnError,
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
import { showMessageToast } from '../lib/feedback';
import { getAppDeploymentVersion } from '../lib/updates/otaUpdates';
import { promptManualOtaUpdate } from '../lib/updates/promptManualOtaUpdate';
import type { NavigateFn, ScreenParams } from '../navigation/types';
import { diag } from '../telemetry/logger';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';

type Props = {
  onNavigate: NavigateFn;
  /** `notice: 'session_expired'` → aviso de sesión caducada; `email` → correo precargado. */
  params?: ScreenParams['login'];
};

const VERSION_TAP_WINDOW_MS = 2000;
const VERSION_TAP_THRESHOLD = 5;

export function LoginScreen({ onNavigate, params }: Props) {
  const { login } = useAuth();
  const { colors } = useTheme();
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(params?.email ?? '');
  const sessionExpiredNotice = params?.notice === 'session_expired';
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [otaBusy, setOtaBusy] = useState(false);
  const [captchaOpen, setCaptchaOpen] = useState(false);
  /** C5: feedback root del form tras error no-captcha (paridad web setError("root")). */
  const [formError, setFormError] = useState<string | null>(null);
  /** Evita doble onPress antes de que `submitting` deshabilite el botón. */
  const submittingRef = useRef(false);
  const versionTapCountRef = useRef(0);
  const versionTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const installedVersion = getAppDeploymentVersion();

  useEffect(() => {
    return () => {
      if (versionTapTimerRef.current) clearTimeout(versionTapTimerRef.current);
    };
  }, []);

  // P10.1: UI Google solo si flag + Client IDs de plataforma.
  const googleConfigured = isGoogleOAuthConfigured();

  const handleAuthError = useCallback(
    async (err: unknown) => {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
        setCaptchaOpen(false);
        setFormError(null);
        onNavigate('cuentaSuspendida', banParamsFromError(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        setCaptchaOpen(false);
        setFormError(null);
        onNavigate('verificarEmail', email.trim() ? { email: email.trim() } : undefined);
        return;
      }
      // C5: captcha → modal sigue abierto + regenera SVG (CaptchaVerifyModal).
      if (!shouldCloseCaptchaModalOnError(err)) {
        return;
      }
      // C5: no-captcha → cierra modal + mensaje en form (+ toast).
      setCaptchaOpen(false);
      const msg = authErrorMessage(err);
      setFormError(msg);
      showMessageToast(msg, 'error');
    },
    [email, onNavigate],
  );

  /** Validación local sin captcha → abre modal (P1.5). */
  const onSubmit = () => {
    if (submittingRef.current) return;
    if (!email.trim() || !password) {
      diag('login', 'blocked local', {
        hasEmail: Boolean(email.trim()),
        hasPassword: Boolean(password),
      });
      showMessageToast(t('login_required_fields'), 'info');
      return;
    }
    setFormError(null);
    setCaptchaOpen(true);
  };

  /** Gesto secreto: 5 toques en la versión → check/fetch OTA (toast, sin Alert). */
  const onVersionPress = () => {
    if (otaBusy || submitting) return;
    versionTapCountRef.current += 1;
    if (versionTapTimerRef.current) clearTimeout(versionTapTimerRef.current);
    versionTapTimerRef.current = setTimeout(() => {
      versionTapCountRef.current = 0;
    }, VERSION_TAP_WINDOW_MS);
    if (versionTapCountRef.current < VERSION_TAP_THRESHOLD) return;
    versionTapCountRef.current = 0;
    if (versionTapTimerRef.current) {
      clearTimeout(versionTapTimerRef.current);
      versionTapTimerRef.current = null;
    }
    setOtaBusy(true);
    void promptManualOtaUpdate({ onAvailable: 'toast' }).finally(() => setOtaBusy(false));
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
      setFormError(null);
      navigateAfterAuth(onNavigate, res);
    } catch (err) {
      // Propagar para CaptchaVerifyModal (reload SVG o onError no-captcha).
      throw err;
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
          <Text style={[styles.title, { color: colors.foreground }]}>{t('login_welcome')}</Text>
          <Text style={[styles.desc, { color: colors.mutedForeground }]}>{t('login_desc')}</Text>
          {sessionExpiredNotice ? (
            <View
              style={[styles.sessionNotice, { borderColor: colors.warning }]}
              testID="login-session-expired"
              accessibilityRole="alert"
            >
              <Ionicons name="time-outline" size={18} color={colors.warning} />
              <Text style={[styles.sessionNoticeText, { color: colors.foreground }]}>
                {t('login_session_expired_notice')}
              </Text>
            </View>
          ) : null}
          {formError ? (
            <Text
              style={[styles.formError, { color: colors.destructive }]}
              testID="login-form-error"
            >
              {formError}
            </Text>
          ) : null}
        </CardHeader>

        <CardContent>
          <View>
            <Label>{t('login_email')}</Label>
            <Input
              value={email}
              onChangeText={(v) => {
                setFormError(null);
                setEmail(v);
              }}
              placeholder={t('email_placeholder')}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              autoCorrect={false}
              editable={!submitting}
              error={Boolean(formError)}
              testID="login-email"
            />
          </View>

          <View>
            <View style={styles.passwordRow}>
              <Label style={{ marginBottom: 0 }}>{t('login_password')}</Label>
              <Pressable onPress={() => onNavigate('recuperar')} testID="login-forgot">
                <Text style={[styles.forgot, { color: colors.accent }]}>{t('login_forgot')}</Text>
              </Pressable>
            </View>
            <Input
              value={password}
              onChangeText={(v) => {
                setFormError(null);
                setPassword(v);
              }}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoComplete="password"
              editable={!submitting}
              error={Boolean(formError)}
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

          <Text style={[styles.footerPrompt, { color: colors.mutedForeground }]}>
            {t('login_no_account')}{' '}
            <Text
              style={[styles.link, { color: colors.accent }]}
              onPress={() => onNavigate('registro')}
              testID="login-register-link"
            >
              {t('login_register_link')}
            </Text>
          </Text>

          {/* Versión visible; 5 toques → OTA (EAS Update / checkAndFetchOtaUpdate). */}
          <Pressable
            onPress={onVersionPress}
            disabled={otaBusy || submitting}
            accessibilityRole="text"
            accessibilityLabel={t('login_app_version_a11y', { version: installedVersion })}
            testID="login-app-version"
            hitSlop={8}
          >
            <Text style={[styles.versionText, { color: colors.mutedForeground }]}>
              {t('login_app_version', { version: installedVersion })}
              {otaBusy ? '…' : ''}
            </Text>
          </Pressable>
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
    textAlign: 'center',
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    textAlign: 'center',
  },
  formError: {
    fontFamily: fonts.medium,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  sessionNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderRadius: 10,
  },
  sessionNoticeText: {
    flex: 1,
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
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
  },
  footerPrompt: {
    fontFamily: fonts.regular,
    fontSize: 13,
    textAlign: 'center',
  },
  link: { fontFamily: fonts.semibold },
  versionText: {
    fontFamily: fonts.regular,
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
  },
});
