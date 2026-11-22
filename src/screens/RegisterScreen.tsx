import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getRegistrationStatus, googleAuth, register, validatePasswordPolicy } from '../api/auth';
import { ApiError } from '../api/errors';
import {
  authErrorMessage,
  banParamsFromError,
  navigateAfterAuth,
  shouldReloadCaptcha,
} from '../auth/authNavigation';
import {
  extractGoogleTokens,
  isGoogleOAuthConfigured,
  useGoogleAuthRequest,
} from '../auth/googleOAuth';
import { AuthPageShell } from '../components/auth/AuthPageShell';
import { GoogleSignInButton } from '../components/auth/GoogleSignInButton';
import { SvgCaptchaBox } from '../components/auth/SvgCaptchaBox';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { useCaptcha } from '../hooks/useCaptcha';
import { NavigateFn } from '../navigation/types';
import { colors } from '../theme/colors';
import { fonts } from '../theme/typography';

type Props = { onNavigate: NavigateFn };

export function RegisterScreen({ onNavigate }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [terms, setTerms] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [registrationEnabled, setRegistrationEnabled] = useState<boolean | null>(null);

  const captcha = useCaptcha('login', true);
  const googleConfigured = isGoogleOAuthConfigured();
  const [googleRequest, googleResponse, promptGoogle] = useGoogleAuthRequest();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const st = await getRegistrationStatus();
        if (!cancelled) setRegistrationEnabled(st.registrationEnabled);
      } catch {
        if (!cancelled) setRegistrationEnabled(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthError = useCallback(
    async (err: unknown) => {
      if (err instanceof ApiError && err.code === 'ACCOUNT_BANNED') {
        onNavigate('cuentaSuspendida', banParamsFromError(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'REGISTRATION_DISABLED') {
        setRegistrationEnabled(false);
        Alert.alert('Registro cerrado', authErrorMessage(err));
        return;
      }
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED') {
        onNavigate('verificarEmail');
        return;
      }
      Alert.alert('No se pudo registrar', authErrorMessage(err));
      if (shouldReloadCaptcha(err)) await captcha.reload();
    },
    [captcha, onNavigate],
  );

  const onSubmit = async () => {
    if (registrationEnabled === false) {
      Alert.alert('Registro cerrado', 'El administrador ha deshabilitado el alta pública.');
      return;
    }
    if (!terms) {
      Alert.alert('Términos', 'Debes aceptar los términos y la política de privacidad.');
      return;
    }
    if (!name.trim() || !email.trim() || !password) {
      Alert.alert('Campos requeridos', 'Completa nombre, correo y contraseña.');
      return;
    }
    if (password !== confirm) {
      Alert.alert('Contraseña', 'Las contraseñas no coinciden.');
      return;
    }
    const policy = validatePasswordPolicy(password);
    if (policy) {
      Alert.alert('Contraseña', policy);
      return;
    }
    if (!captcha.captchaId || !captcha.captchaAnswer.trim()) {
      Alert.alert('Captcha', 'Completa el código de seguridad.');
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

  useEffect(() => {
    if (!googleResponse) return;
    if (googleResponse.type !== 'success') {
      if (googleResponse.type === 'error') {
        Alert.alert('Google', googleResponse.error?.message ?? 'Registro con Google fallido.');
      }
      return;
    }
    const tokens = extractGoogleTokens(googleResponse);
    if (!tokens) {
      Alert.alert('Google', 'No se recibió id_token ni access_token.');
      return;
    }
    let cancelled = false;
    (async () => {
      setGoogleLoading(true);
      try {
        const res = await googleAuth({
          credential: tokens.credential,
          accessToken: tokens.accessToken,
          mode: 'register',
        });
        if (!cancelled) navigateAfterAuth(onNavigate, res);
      } catch (err) {
        if (!cancelled) await handleAuthError(err);
      } finally {
        if (!cancelled) setGoogleLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [googleResponse, handleAuthError, onNavigate]);

  return (
    <AuthPageShell
      brandingTagline="Bienvenido. Has llegado al lugar indicado para comprar lo que desees."
      footerText="© 2026 TM-NextGen. Todos los derechos reservados."
      onBack={() => onNavigate('login')}
    >
      <Card>
        <CardHeader>
          <Text style={styles.title}>Crear una cuenta</Text>
          <Text style={styles.desc}>Únete y olvida las colas.</Text>
          {registrationEnabled === false ? (
            <Text style={styles.warn}>El registro público está temporalmente cerrado.</Text>
          ) : null}
        </CardHeader>

        <CardContent>
          <View>
            <Label>Nombre completo</Label>
            <Input
              value={name}
              onChangeText={setName}
              placeholder="Tu nombre"
              editable={!submitting && registrationEnabled !== false}
            />
          </View>
          <View>
            <Label>Correo electrónico</Label>
            <Input
              value={email}
              onChangeText={setEmail}
              placeholder="tu@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!submitting && registrationEnabled !== false}
            />
          </View>
          <View>
            <Label>Contraseña</Label>
            <Input
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              editable={!submitting && registrationEnabled !== false}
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
            <Label>Confirmar contraseña</Label>
            <Input
              value={confirm}
              onChangeText={setConfirm}
              placeholder="••••••••"
              secureTextEntry={!showConfirm}
              editable={!submitting && registrationEnabled !== false}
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
            <Label>Código de seguridad</Label>
            <SvgCaptchaBox
              svg={captcha.captchaSvg}
              loading={captcha.loading}
              onRefresh={() => void captcha.reload()}
            />
            <Input
              value={captcha.captchaAnswer}
              onChangeText={captcha.setCaptchaAnswer}
              placeholder="Escribe los caracteres"
              autoCapitalize="none"
              editable={!submitting}
            />
          </View>

          <Pressable style={styles.termsRow} onPress={() => setTerms((v) => !v)}>
            <View style={[styles.checkbox, terms && styles.checkboxOn]}>
              {terms ? <Ionicons name="checkmark" size={12} color={colors.white} /> : null}
            </View>
            <Text style={styles.termsText}>
              Acepto los Términos y Condiciones Política de Privacidad
            </Text>
          </Pressable>
        </CardContent>

        <CardFooter>
          <Button
            onPress={() => void onSubmit()}
            loading={submitting}
            disabled={registrationEnabled === false || googleLoading}
          >
            Crear cuenta
          </Button>

          <View style={styles.divider}>
            <View style={styles.line} />
            <Text style={styles.or}>O</Text>
            <View style={styles.line} />
          </View>

          <GoogleSignInButton
            mode="register"
            loading={googleLoading}
            disabled={
              !googleConfigured ||
              !googleRequest ||
              submitting ||
              registrationEnabled === false
            }
            onPress={() => {
              if (!googleConfigured) {
                Alert.alert(
                  'Google no configurado',
                  'Define EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID (y Android/iOS si aplica) en .env.',
                );
                return;
              }
              void promptGoogle();
            }}
          />

          <Text style={styles.footerPrompt}>
            ¿Ya tienes una cuenta?{' '}
            <Text style={styles.link} onPress={() => onNavigate('login')}>
              Inicia sesión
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
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { fontFamily: fonts.regular, fontSize: 12, color: colors.mutedForeground },
  footerPrompt: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  link: { color: colors.accent, fontFamily: fonts.semibold },
});
