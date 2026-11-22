import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { googleAuth, login } from '../api/auth';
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

export function LoginScreen({ onNavigate }: Props) {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const captcha = useCaptcha('login', true);
  const googleConfigured = isGoogleOAuthConfigured();
  const [googleRequest, googleResponse, promptGoogle] = useGoogleAuthRequest();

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
      Alert.alert('No se pudo iniciar sesión', authErrorMessage(err));
      if (shouldReloadCaptcha(err)) await captcha.reload();
    },
    [captcha, onNavigate],
  );

  const onSubmit = async () => {
    if (!email.trim() || !password || !captcha.captchaId || !captcha.captchaAnswer.trim()) {
      Alert.alert('Campos requeridos', 'Completa correo, contraseña y código de seguridad.');
      return;
    }
    setSubmitting(true);
    try {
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
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!googleResponse) return;
    if (googleResponse.type !== 'success') {
      if (googleResponse.type === 'error') {
        Alert.alert('Google', googleResponse.error?.message ?? 'Inicio con Google cancelado o fallido.');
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
          mode: 'login',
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
      brandingTagline="La evolución está aquí. Sin dejar de ser cubano. Sin dejar de ser seguro."
      footerText="© 2026 TM-NexGen. Todos los derechos reservados."
      onBack={() => onNavigate('shop')}
    >
      <Card>
        <CardHeader>
          <Text style={styles.title}>Bienvenido de nuevo</Text>
          <Text style={styles.desc}>Ingresa tus credenciales para acceder a tu cuenta</Text>
        </CardHeader>

        <CardContent>
          <View>
            <Label>Correo electrónico</Label>
            <Input
              value={email}
              onChangeText={setEmail}
              placeholder="tu@email.com"
              keyboardType="email-address"
              autoCapitalize="none"
              editable={!submitting}
            />
          </View>

          <View>
            <View style={styles.passwordRow}>
              <Label style={{ marginBottom: 0 }}>Contraseña</Label>
              <Pressable onPress={() => onNavigate('recuperar')}>
                <Text style={styles.forgot}>¿Olvidaste tu contraseña?</Text>
              </Pressable>
            </View>
            <Input
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry={!showPassword}
              editable={!submitting}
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
            {captcha.devAnswer ? (
              <Text style={styles.devHint}>Dev answer: {captcha.devAnswer}</Text>
            ) : null}
          </View>
        </CardContent>

        <CardFooter>
          <Button onPress={() => void onSubmit()} loading={submitting} disabled={googleLoading}>
            Iniciar sesión
          </Button>

          <View style={styles.divider}>
            <View style={styles.line} />
            <Text style={styles.or}>O</Text>
            <View style={styles.line} />
          </View>

          <GoogleSignInButton
            mode="login"
            loading={googleLoading}
            disabled={!googleConfigured || !googleRequest || submitting}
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
            ¿No tienes cuenta?{' '}
            <Text style={styles.link} onPress={() => onNavigate('registro')}>
              Regístrate aquí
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
  devHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.mutedForeground,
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
