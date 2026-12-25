import { useTheme } from '../theme/ThemeProvider';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { resetPassword, validatePasswordPolicy } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { authErrorMessage } from '../auth/authNavigation';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { t } from '../i18n';
import { showMessageToast } from '../lib/feedback';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { secureStorage } from '../security/secureStorage';
import { type ColorTokens, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['recuperarNueva'];
};

export function NewPasswordScreen({ onNavigate, params }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { hasToken, logout } = useAuth();
  const [show1, setShow1] = useState(false);
  const [show2, setShow2] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [token, setToken] = useState(params?.token ?? '');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (params?.token) setToken(params.token);
  }, [params?.token]);

  const onSubmit = async () => {
    if (!token.trim()) {
      showMessageToast(t('new_password_token_missing'), 'info');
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
    if (submitting) return;
    setSubmitting(true);
    try {
      await resetPassword({ token: token.trim(), newPassword: password });
      // authVersion++ en servidor: JWT previos dejan de valer; limpiar locales ya.
      await secureStorage.clearAuthSession();
      await secureStorage.clearStoredCredentials().catch(() => undefined);
      setSuccess(true);
    } catch (err) {
      showMessageToast(authErrorMessage(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const goToLogin = () => {
    void (async () => {
      // Si había sesión en memoria, cerrarla (también navega vía sessionEndReason).
      if (hasToken) {
        await logout().catch(() => undefined);
      }
      onNavigate('login');
    })();
  };

  return (
    <View style={styles.root}>
      <ImageBackground
        source={require('../../assets/background/kmcero.jpg')}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
      >
        <View style={styles.overlay} />
      </ImageBackground>

      <SafeAreaView style={styles.safe}>
        <KeyboardAvoidingView
          style={styles.keyboard}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Pressable
              onPress={goToLogin}
              style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.85 }]}
            >
              <Ionicons name="arrow-back" size={16} color={colors.foreground} />
              <Text style={styles.backText}>{t('common_back')}</Text>
            </Pressable>

            <Card>
            {success ? (
              <>
                <CardHeader style={{ alignItems: 'flex-start' }}>
                  <Text style={styles.title} testID="new-password-success">
                    {t('new_password_success')}
                  </Text>
                </CardHeader>
                <CardFooter>
                  <Button onPress={goToLogin} testID="new-password-back-login">
                    {t('back_to_login')}
                  </Button>
                </CardFooter>
              </>
            ) : (
              <>
                <CardHeader style={{ alignItems: 'flex-start' }}>
                  <Text style={styles.title}>{t('new_password_title')}</Text>
                  <Text style={styles.desc}>{t('new_password_desc')}</Text>
                </CardHeader>
                <CardContent>
                  {!params?.token ? (
                    <View>
                      <Label>{t('new_password_token_label')}</Label>
                      <Input
                        value={token}
                        onChangeText={setToken}
                        placeholder={t('new_password_token_placeholder')}
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!submitting}
                        testID="new-password-token"
                      />
                    </View>
                  ) : null}
                  <View>
                    <Label>{t('new_password_label')}</Label>
                    <Input
                      value={password}
                      onChangeText={setPassword}
                      secureTextEntry={!show1}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      editable={!submitting}
                      testID="new-password-input"
                      rightElement={
                        <Pressable onPress={() => setShow1((v) => !v)} hitSlop={8}>
                          <Ionicons
                            name={show1 ? 'eye-off-outline' : 'eye-outline'}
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
                      secureTextEntry={!show2}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      editable={!submitting}
                      testID="new-password-confirm"
                      rightElement={
                        <Pressable onPress={() => setShow2((v) => !v)} hitSlop={8}>
                          <Ionicons
                            name={show2 ? 'eye-off-outline' : 'eye-outline'}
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
                    onPress={() => void onSubmit()}
                    loading={submitting}
                    testID="new-password-submit"
                  >
                    {t('new_password_submit')}
                  </Button>
                </CardFooter>
              </>
            )}
          </Card>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.primary },
  overlay: { ...(StyleSheet.absoluteFill as object), backgroundColor: colors.overlayLight },
  safe: { flex: 1 },
  keyboard: { flex: 1 },
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing['3xl'],
    gap: spacing.md,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accent + '80',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  backText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.primaryForeground,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 24,
    color: colors.foreground,
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    lineHeight: 20,
  },
});
}
