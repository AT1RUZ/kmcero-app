import { useTheme } from '../theme/ThemeProvider';
import React, { useMemo, useRef, useState } from 'react';
import {
  ImageBackground,
  Keyboard,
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
import { forgotPassword, isValidRecoveryEmail } from '../api/auth';
import { authErrorMessage } from '../auth/authNavigation';
import { SvgCaptchaBox } from '../components/auth/SvgCaptchaBox';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '../components/ui/Card';
import { Input } from '../components/ui/Input';
import { Label } from '../components/ui/Label';
import { useCaptcha } from '../hooks/useCaptcha';
import { t } from '../i18n';
import { showMessageToast } from '../lib/feedback';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { ThemeToggle } from '../components/theme/ThemeToggle';
import { type ColorTokens, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['recuperar'];
};

export function RecoverScreen({ onNavigate, params }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const fromProfile = params?.from === 'perfil';
  const [email, setEmail] = useState(params?.email?.trim() ?? '');
  const [done, setDone] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  /** Feedback visible en tarjeta (los toast info se perdían sobre el chrome primary). */
  const [formError, setFormError] = useState<string | null>(null);
  const submittingRef = useRef(false);
  const captcha = useCaptcha('login', true);

  const goBack = () => {
    if (fromProfile) {
      onNavigate('cuenta', { section: 'profile' });
      return;
    }
    onNavigate('login');
  };

  const onSubmit = async () => {
    if (submittingRef.current || done) return;
    Keyboard.dismiss();

    const normalized = email.trim().toLowerCase();
    if (!normalized) {
      const msg = t('recover_email_required');
      setFormError(msg);
      showMessageToast(msg, 'info');
      return;
    }
    if (!isValidRecoveryEmail(normalized)) {
      const msg = t('recover_email_invalid');
      setFormError(msg);
      showMessageToast(msg, 'info');
      return;
    }
    if (!captcha.captchaId || !captcha.captchaAnswer.trim()) {
      const msg = t('captcha_required');
      setFormError(msg);
      showMessageToast(msg, 'info');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setFormError(null);
    try {
      // Anti-oráculo: HTTP OK siempre (captcha mal, email inexistente, etc.).
      // La UI solo puede mostrar el mensaje genérico; no hay señal de captcha incorrecto.
      await forgotPassword({
        email: normalized,
        svgCaptchaId: captcha.captchaId,
        svgCaptchaAnswer: captcha.captchaAnswer.trim(),
      });
      setDone(true);
      showMessageToast(t('recover_done'), 'success');
    } catch (err) {
      const msg = authErrorMessage(err);
      setFormError(msg);
      showMessageToast(msg, 'error');
    } finally {
      // El id se consume en servidor tras cualquier intento; regenerar sin bloquear el feedback.
      try {
        await captcha.reload();
      } catch {
        // useCaptcha ya notifica fallos de carga.
      }
      submittingRef.current = false;
      setSubmitting(false);
    }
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
        <View style={styles.topBar}>
          <View style={{ flex: 1 }} />
          <ThemeToggle surface="overlay" />
        </View>

        <KeyboardAvoidingView
          style={styles.keyboard}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
        >
          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Pressable
              onPress={goBack}
              style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.85 }]}
              accessibilityRole="button"
              testID="recover-back"
            >
              <Ionicons name="arrow-back" size={16} color={colors.foreground} />
              <Text style={styles.backText}>{t('common_back')}</Text>
            </Pressable>

            <Card>
              <CardHeader style={{ alignItems: 'flex-start' }}>
                <Text style={styles.title}>{t('recover_title')}</Text>
                <Text style={styles.desc}>{t('recover_desc')}</Text>
                {formError ? (
                  <Text style={styles.formError} testID="recover-form-error">
                    {formError}
                  </Text>
                ) : null}
              </CardHeader>

              <CardContent>
                <View style={styles.captchaBox}>
                  <Text style={styles.captchaLabel}>{t('recover_visual_check')}</Text>
                  <SvgCaptchaBox
                    svg={captcha.captchaSvg}
                    loading={captcha.loading}
                    onRefresh={() => {
                      setFormError(null);
                      void captcha.reload();
                    }}
                  />
                  <Input
                    value={captcha.captchaAnswer}
                    onChangeText={(v) => {
                      setFormError(null);
                      captcha.setCaptchaAnswer(v);
                    }}
                    placeholder={t('captcha_placeholder')}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="off"
                    textContentType="oneTimeCode"
                    spellCheck={false}
                    keyboardType="visible-password"
                    importantForAutofill="no"
                    editable={!done && !submitting && !captcha.loading}
                    error={Boolean(formError)}
                    testID="recover-captcha-input"
                  />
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
                    editable={!done && !submitting}
                    error={Boolean(formError)}
                    testID="recover-email"
                  />
                </View>
              </CardContent>

              <CardFooter>
                <Button
                  onPress={() => void onSubmit()}
                  disabled={done || submitting}
                  loading={submitting}
                  testID="recover-submit"
                >
                  {t('recover_submit')}
                </Button>

                {done ? (
                  <View style={styles.doneBox}>
                    <Text style={styles.doneText} testID="recover-done">
                      {t('recover_done')}
                    </Text>
                    <Button variant="outline" onPress={goBack} testID="recover-done-back">
                      {fromProfile ? t('common_back') : t('back_to_login')}
                    </Button>
                  </View>
                ) : null}
              </CardFooter>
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
    topBar: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      paddingHorizontal: spacing.lg,
      paddingTop: spacing.sm,
    },
    content: {
      paddingHorizontal: spacing.lg,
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
    formError: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.destructive,
      lineHeight: 18,
      marginTop: 8,
    },
    captchaBox: { gap: 8 },
    captchaLabel: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
    },
    doneBox: {
      gap: 10,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: 16,
      marginTop: 8,
    },
    doneText: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.foreground,
      textAlign: 'center',
      lineHeight: 20,
    },
  });
}
