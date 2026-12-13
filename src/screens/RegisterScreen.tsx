import React, { useCallback, useState, useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isCubanIdCardFormat } from '../api/addressValidation';
import { validatePasswordPolicy } from '../api/auth';
import { ApiError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import {
  authErrorMessage,
  banParamsFromError,
  navigateAfterAuth,
  shouldCloseCaptchaModalOnError,
} from '../auth/authNavigation';
import { isGoogleOAuthConfigured } from '../auth/googleOAuth';
import { useRegistrationStatusQuery } from '../query/authQueries';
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
import { promptManualOtaUpdate } from '../lib/updates/promptManualOtaUpdate';
import { NavigateFn } from '../navigation/types';
import type { ColorTokens } from '../theme/colors';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';

type Props = { onNavigate: NavigateFn };

export function RegisterScreen({ onNavigate }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { register } = useAuth();
  const registrationQuery = useRegistrationStatusQuery(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [terms, setTerms] = useState(false);
  const [name, setName] = useState('');
  const [carnet, setCarnet] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [otaBusy, setOtaBusy] = useState(false);
  const [captchaOpen, setCaptchaOpen] = useState(false);
  /** C5: feedback root del form tras error no-captcha (paridad web setError("root")). */
  const [formError, setFormError] = useState<string | null>(null);
  const [carnetError, setCarnetError] = useState<string | null>(null);
  const [registrationEnabledOverride, setRegistrationEnabledOverride] = useState<boolean | null>(
    null,
  );

  // P10.1: UI Google solo si flag + Client IDs de plataforma.
  const googleConfigured = isGoogleOAuthConfigured();

  const registrationEnabled =
    registrationEnabledOverride ??
    (registrationQuery.isError
      ? true
      : (registrationQuery.data?.registrationEnabled ?? null));

  const handleAuthError = useCallback(
    async (err: unknown) => {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
        setCaptchaOpen(false);
        setFormError(null);
        onNavigate('cuentaSuspendida', banParamsFromError(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'REGISTRATION_DISABLED') {
        setCaptchaOpen(false);
        setRegistrationEnabledOverride(false);
        const msg = authErrorMessage(err);
        setFormError(msg);
        showMessageToast(msg, 'error');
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
      const raw =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : String(err ?? '');
      if (/identityCard|identity.?card|carnet|CI\b/i.test(raw)) {
        setCarnetError(t('register_carnet_invalid'));
      }
      setFormError(msg);
      showMessageToast(msg, 'error');
    },
    [email, onNavigate],
  );

  /** Validación local sin captcha → abre modal (P1.5). */
  const onSubmit = () => {
    if (registrationEnabled === false) {
      showMessageToast(t('register_closed_body'), 'info');
      return;
    }
    if (!terms) {
      showMessageToast(t('register_terms_required'), 'info');
      return;
    }
    const digits = carnet.replace(/\D/g, '');
    if (!name.trim() || !email.trim() || !password) {
      showMessageToast(t('register_required_fields'), 'info');
      return;
    }
    if (!digits) {
      setCarnetError(t('register_carnet_required'));
      showMessageToast(t('register_carnet_required'), 'info');
      return;
    }
    if (!isCubanIdCardFormat(digits)) {
      setCarnetError(t('register_carnet_invalid'));
      showMessageToast(t('register_carnet_invalid'), 'info');
      return;
    }
    if (password !== confirm) {
      showMessageToast(t('password_mismatch'), 'info');
      return;
    }
    const policy = validatePasswordPolicy(password);
    if (policy) {
      showMessageToast(policy, 'info');
      return;
    }
    setCarnetError(null);
    setFormError(null);
    setCaptchaOpen(true);
  };

  const onCaptchaConfirm = async (payload: CaptchaVerifyPayload) => {
    setSubmitting(true);
    try {
      const res = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        identityCard: carnet.replace(/\D/g, ''),
        svgCaptchaId: payload.svgCaptchaId,
        svgCaptchaAnswer: payload.svgCaptchaAnswer,
        role: 'BUYER',
      });
      setCaptchaOpen(false);
      setFormError(null);
      setCarnetError(null);
      navigateAfterAuth(onNavigate, res);
    } catch (err) {
      // Propagar para CaptchaVerifyModal (reload SVG o onError no-captcha).
      throw err;
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthPageShell
      brandingTagline={t('register_tagline')}
      footerText={t('auth_footer')}
      onBack={() => onNavigate('login')}
    >
      <Card>
        <CardHeader>
          <Text style={styles.title}>{t('register_heading')}</Text>
          <Text style={styles.desc}>{t('register_desc')}</Text>
          {registrationEnabled === false ? (
            <Text style={styles.warn} testID="register-closed">
              {t('register_closed_banner')}
            </Text>
          ) : null}
          {formError ? (
            <Text style={styles.formError} testID="register-form-error">
              {formError}
            </Text>
          ) : null}
        </CardHeader>

        <CardContent>
          <View>
            <Label>{t('register_name')}</Label>
            <Input
              value={name}
              onChangeText={(v) => {
                setFormError(null);
                setName(v);
              }}
              placeholder={t('register_name_placeholder')}
              autoComplete="name"
              editable={!submitting && registrationEnabled !== false}
              error={Boolean(formError)}
              testID="register-name"
            />
          </View>
          <View>
            <Label>{t('register_carnet')}</Label>
            <Input
              value={carnet}
              onChangeText={(v) => {
                setFormError(null);
                setCarnetError(null);
                setCarnet(v.replace(/\D/g, '').slice(0, 11));
              }}
              placeholder={t('register_carnet_placeholder')}
              keyboardType="number-pad"
              maxLength={11}
              autoComplete="off"
              textContentType="none"
              editable={!submitting && registrationEnabled !== false}
              error={Boolean(carnetError) || Boolean(formError)}
              testID="register-carnet"
            />
            {carnetError ? (
              <Text style={styles.fieldError} testID="register-carnet-error">
                {carnetError}
              </Text>
            ) : null}
          </View>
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
              editable={!submitting && registrationEnabled !== false}
              error={Boolean(formError)}
              testID="register-email"
            />
          </View>
          <View>
            <Label>{t('login_password')}</Label>
            <Input
              value={password}
              onChangeText={(v) => {
                setFormError(null);
                setPassword(v);
              }}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoComplete="new-password"
              editable={!submitting && registrationEnabled !== false}
              error={Boolean(formError)}
              testID="register-password"
              rightElement={
                <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.mutedForeground}
                  />
                </Pressable>
              }
            />
          </View>
          <View>
            <Label>{t('register_confirm_password')}</Label>
            <Input
              value={confirm}
              onChangeText={(v) => {
                setFormError(null);
                setConfirm(v);
              }}
              placeholder="••••••••"
              secureTextEntry={!showConfirm}
              autoComplete="new-password"
              editable={!submitting && registrationEnabled !== false}
              error={Boolean(formError)}
              testID="register-confirm-password"
              rightElement={
                <Pressable onPress={() => setShowConfirm((v) => !v)} hitSlop={8}>
                  <Ionicons
                    name={showConfirm ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.mutedForeground}
                  />
                </Pressable>
              }
            />
          </View>

          <Pressable
            style={styles.termsRow}
            onPress={() => setTerms((v) => !v)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: terms }}
            testID="register-terms"
          >
            <View style={[styles.checkbox, terms && styles.checkboxOn]}>
              {terms ? <Ionicons name="checkmark" size={12} color={colors.white} /> : null}
            </View>
            <Text style={styles.termsText}>{t('register_terms_accept')}</Text>
          </Pressable>
        </CardContent>

        <CardFooter>
          <Button
            onPress={onSubmit}
            loading={submitting}
            disabled={registrationEnabled === false || submitting}
            testID="register-submit"
          >
            {t('register_submit')}
          </Button>

          {googleConfigured ? (
            <GoogleOAuthControls
              mode="register"
              onNavigate={onNavigate}
              submitting={submitting}
              disabled={registrationEnabled === false}
              onAuthError={handleAuthError}
            />
          ) : null}

          <Text style={styles.footerPrompt}>
            {t('register_have_account')}{' '}
            <Text style={styles.link} onPress={() => onNavigate('login')} testID="register-login-link">
              {t('register_login_link')}
            </Text>
          </Text>

          <Button
            variant="outline"
            onPress={() => {
              if (otaBusy || submitting) return;
              setOtaBusy(true);
              void promptManualOtaUpdate().finally(() => setOtaBusy(false));
            }}
            loading={otaBusy}
            disabled={otaBusy || submitting}
            testID="register-ota-check"
          >
            {t('updates_ota_check')}
          </Button>
        </CardFooter>
      </Card>

      <CaptchaVerifyModal
        visible={captchaOpen}
        purpose="login"
        onClose={() => setCaptchaOpen(false)}
        onConfirm={onCaptchaConfirm}
        onError={handleAuthError}
        testIDPrefix="register-captcha-modal"
      />
    </AuthPageShell>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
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
  warn: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.destructive,
    textAlign: 'center',
    marginTop: 4,
  },
  formError: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.destructive,
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 18,
  },
  fieldError: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.destructive,
    marginTop: 4,
  },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 4 },
  checkbox: {
    width: 16,
    height: 16,
    marginTop: 2,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  termsText: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.foreground,
    lineHeight: 18,
  },
  footerPrompt: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  link: { color: colors.accent, fontFamily: fonts.semibold },
});
}
