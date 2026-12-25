import { useTheme } from '../../theme/ThemeProvider';
/**
 * Modal grande de verificación SVG post-CTA (P1.5 — paridad web).
 *
 * Turnstile: en web puede ir en el mismo Dialog si está configurado. La app oficial
 * usa SVG + attest/PoP; no hay cliente Turnstile nativo ni evidencia de que el
 * backend lo exija al cliente app — no se envía turnstileToken.
 *
 * C5: error captcha → mantener abierto + regenerar SVG; error no-captcha → onError
 * (el padre cierra el modal y pone feedback en el form).
 */

import React, { useEffect, useRef, useState, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { CaptchaPurpose } from '../../api/types';
import { authErrorMessage, shouldReloadCaptcha } from '../../auth/authNavigation';
import { useCaptcha } from '../../hooks/useCaptcha';
import { t } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { type ColorTokens } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { KeyboardAwareModalFrame } from '../ui/KeyboardAwareModalFrame';
import { Label } from '../ui/Label';
import { SvgCaptchaBox } from './SvgCaptchaBox';

export type CaptchaVerifyPayload = {
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
};

type Props = {
  visible: boolean;
  /** Mismo purpose que `GET captcha?purpose=` (login/register usan `login` en app oficial). */
  purpose?: CaptchaPurpose;
  onClose: () => void;
  /**
   * Auth real (login/register). Si resuelve, el padre cierra el modal / navega.
   * Si lanza, el modal recarga el captcha cuando `shouldReloadCaptcha` aplica.
   */
  onConfirm: (payload: CaptchaVerifyPayload) => Promise<void>;
  /**
   * Errores de auth no-captcha (credenciales, ban, red, etc.).
   * El padre debe cerrar el modal y mostrar feedback en el form (C5).
   */
  onError?: (err: unknown) => void | Promise<void>;
  testIDPrefix?: string;
  /** Textos propios (p. ej. relogin de sesión caducada); por defecto, captcha genérico. */
  title?: string;
  description?: string;
};

export function CaptchaVerifyModal({
  visible,
  purpose = 'login',
  onClose,
  onConfirm,
  onError,
  testIDPrefix = 'captcha-modal',
  title,
  description,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // Carga solo al abrir (autoLoad=false); no al montar la pantalla de auth.
  const captcha = useCaptcha(purpose, false);
  const [busy, setBusy] = useState(false);
  const [challengeError, setChallengeError] = useState<string | null>(null);
  const reloadRef = useRef(captcha.reload);
  reloadRef.current = captcha.reload;

  useEffect(() => {
    if (!visible) {
      setChallengeError(null);
      return;
    }
    void reloadRef.current();
  }, [visible]);

  const submit = async () => {
    if (busy || captcha.loading) return;
    if (!captcha.captchaId || !captcha.captchaAnswer.trim()) {
      showMessageToast(t('captcha_required'), 'info');
      return;
    }
    setBusy(true);
    setChallengeError(null);
    try {
      await onConfirm({
        svgCaptchaId: captcha.captchaId,
        svgCaptchaAnswer: captcha.captchaAnswer.trim(),
      });
    } catch (err) {
      if (shouldReloadCaptcha(err)) {
        // C5: captcha wrong/regenerate → modal abierto + nuevo SVG.
        setChallengeError(authErrorMessage(err));
        await captcha.reload();
      } else {
        // C5: no-captcha → padre cierra modal + feedback form.
        await onError?.(err);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAwareModalFrame
      visible={visible}
      onClose={onClose}
      cardTestID={testIDPrefix}
      contentContainerStyle={styles.scrollBody}
    >
      <Text style={styles.title}>{title ?? t('captcha_modal_title')}</Text>
      <Text style={styles.desc}>{description ?? t('captcha_modal_desc')}</Text>

      <View style={styles.captchaBlock}>
        <Label>{t('captcha_label')}</Label>
        <SvgCaptchaBox
          svg={captcha.captchaSvg}
          loading={captcha.loading}
          onRefresh={() => {
            setChallengeError(null);
            void captcha.reload();
          }}
        />
        <Input
          value={captcha.captchaAnswer}
          onChangeText={(v) => {
            setChallengeError(null);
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
          editable={!busy && !captcha.loading}
          error={Boolean(challengeError)}
          testID={`${testIDPrefix}-input`}
        />
        {challengeError ? (
          <Text style={styles.challengeError} testID={`${testIDPrefix}-error`}>
            {challengeError}
          </Text>
        ) : null}
      </View>

      <View style={styles.row}>
        <Button
          variant="outline"
          onPress={onClose}
          disabled={busy}
          style={{ flex: 1 }}
          testID={`${testIDPrefix}-cancel`}
        >
          {t('cancel')}
        </Button>
        <Button
          onPress={() => void submit()}
          loading={busy}
          disabled={busy || captcha.loading || !captcha.captchaId}
          style={{ flex: 1 }}
          testID={`${testIDPrefix}-confirm`}
        >
          {t('common_continue')}
        </Button>
      </View>
    </KeyboardAwareModalFrame>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  scrollBody: {
    padding: spacing.lg,
    gap: 12,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.foreground,
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.mutedForeground,
    lineHeight: 20,
  },
  captchaBlock: { gap: 8 },
  challengeError: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.destructive,
    lineHeight: 16,
  },
  row: { flexDirection: 'row', gap: 10, marginTop: 8 },
});
}
