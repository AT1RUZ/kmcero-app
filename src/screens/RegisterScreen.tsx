import React, { useCallback, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { validatePasswordPolicy } from '../api/auth';
import { ApiError } from '../api/errors';
import { useAuth } from '../auth/AuthContext';
import {
  authErrorMessage,
  banParamsFromError,
  navigateAfterAuth,
  shouldReloadCaptcha,
} from '../auth/authNavigation';
import { isGoogleOAuthConfigured } from '../auth/googleOAuth';
import { useRegistrationStatusQuery } from '../query/authQueries';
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
import { colors } from '../theme/colors';
import { fonts } from '../theme/typography';

type Props = { onNavigate: NavigateFn };

export function RegisterScreen({ onNavigate }: Props) {
  const { register } = useAuth();
  const registrationQuery = useRegistrationStatusQuery(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [terms, setTerms] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [registrationEnabledOverride, setRegistrationEnabledOverride] = useState<boolean | null>(
    null,
  );

  const captcha = useCaptcha('login', true);
  // TODO: Google Auth se implementará más adelante (flag EXPO_PUBLIC_ENABLE_GOOGLE_AUTH).
  const googleConfigured = isGoogleOAuthConfigured();

  const registrationEnabled =
    registrationEnabledOverride ??
    (registrationQuery.isError
      ? true
      : (registrationQuery.data?.registrationEnabled ?? null));

  const handleAuthError = useCallback(
    async (err: unknown) => {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
        onNavigate('cuentaSuspendida', banParamsFromError(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'REGISTRATION_DISABLED') {
        setRegistrationEnabledOverride(false);
        Alert.alert(t('register_closed_title'), authErrorMessage(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        onNavigate('verificarEmail');
        return;
      }
      Alert.alert(t('register_failed'), authErrorMessage(err));
      if (shouldReloadCaptcha(err)) await captcha.reload();
    },
    [captcha, onNavigate],
  );

  const onSubmit = async () => {
    if (registrationEnabled === false) {
      Alert.alert(t('register_closed_title'), t('register_closed_body'));
      return;
    }
    if (!terms) {
      Alert.alert(t('register_terms_title'), t('register_terms_required'));
      return;
    }
    if (!name.trim() || !email.trim() || !password) {
      Alert.alert(t('fields_required'), t('register_required_fields'));
      return;
    }
    if (password !== confirm) {
      Alert.alert(t('password_title'), t('password_mismatch'));
      return;
    }
    const policy = validatePasswordPolicy(password);
    if (policy) {
      Alert.alert(t('password_title'), policy);
      return;
    }
    if (!captcha.captchaId || !captcha.captchaAnswer.trim()) {
      Alert.alert(t('captcha_label'), t('captcha_required'));
      return;
    }

    setSubmitting(true);
    try {
      const res = await register({
        name: name.trim(),
        email: email.trim(),
        password,
        svgCaptchaId: captcha.captchaId,
        svgCaptchaAnswer: captcha.captchaAnswer.trim(),
        role: 'BUYER',
      });
      navigateAfterAuth(onNavigate, res);
    } catch (err) {
      await handleAuthError(err);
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
        </CardHeader>

        <CardContent>
          <View>
            <Label>{t('register_name')}</Label>
            <Input
              value={name}
              onChangeText={setName}
              placeholder={t('register_name_placeholder')}
              autoComplete="name"
              editable={!submitting && registrationEnabled !== false}
              testID="register-name"
            />
          </View>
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
              editable={!submitting && registrationEnabled !== false}
              testID="register-email"
            />
          </View>
          <View>
            <Label>{t('login_password')}</Label>
            <Input
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              autoComplete="new-password"
              editable={!submitting && registrationEnabled !== false}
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
              onChangeText={setConfirm}
              placeholder="••••••••"
              secureTextEntry={!showConfirm}
              autoComplete="new-password"
              editable={!submitting && registrationEnabled !== false}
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
              keyboardType="visible-password"
              importantForAutofill="no"
              editable={!submitting && !captcha.loading}
              testID="register-captcha-input"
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
            onPress={() => void onSubmit()}
            loading={submitting}
            disabled={registrationEnabled === false}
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
  warn: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.destructive,
    textAlign: 'center',
    marginTop: 4,
  },
  captchaBlock: { gap: 8 },
  termsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 4 },
  checkbox: {
    width: 16,
    height: 16,
    marginTop: 2,
    borderWidth: 2,
    borderColor: '#94A3B8',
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
