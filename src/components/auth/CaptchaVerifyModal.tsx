/**
 * Modal grande de verificación SVG post-CTA (P1.5 — paridad web).
 *
 * Turnstile: en web puede ir en el mismo Dialog si está configurado. La app oficial
 * usa SVG + attest/PoP; no hay cliente Turnstile nativo ni evidencia de que el
 * backend lo exija al cliente app — no se envía turnstileToken.
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { CaptchaPurpose } from '../../api/types';
import { shouldReloadCaptcha } from '../../auth/authNavigation';
import { useCaptcha } from '../../hooks/useCaptcha';
import { t } from '../../i18n';
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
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
  /** Errores de auth (ban, email, credenciales, etc.) — sin reload de captcha. */
  onError?: (err: unknown) => void | Promise<void>;
  testIDPrefix?: string;
};

export function CaptchaVerifyModal({
  visible,
  purpose = 'login',
  onClose,
  onConfirm,
  onError,
  testIDPrefix = 'captcha-modal',
}: Props) {
  // Carga solo al abrir (autoLoad=false); no al montar la pantalla de auth.
  const captcha = useCaptcha(purpose, false);
  const [busy, setBusy] = useState(false);
  const reloadRef = useRef(captcha.reload);
  reloadRef.current = captcha.reload;

  useEffect(() => {
    if (!visible) return;
    void reloadRef.current();
  }, [visible]);

  const submit = async () => {
    if (busy || captcha.loading) return;
    if (!captcha.captchaId || !captcha.captchaAnswer.trim()) {
      Alert.alert(t('captcha_label'), t('captcha_required'));
      return;
    }
    setBusy(true);
    try {
      await onConfirm({
        svgCaptchaId: captcha.captchaId,
        svgCaptchaAnswer: captcha.captchaAnswer.trim(),
      });
    } catch (err) {
      if (shouldReloadCaptcha(err)) await captcha.reload();
      await onError?.(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
          style={styles.keyboard}
        >
          <View style={styles.card} testID={testIDPrefix}>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              contentContainerStyle={styles.scrollBody}
            >
              <Text style={styles.title}>{t('captcha_modal_title')}</Text>
              <Text style={styles.desc}>{t('captcha_modal_desc')}</Text>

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
                  editable={!busy && !captcha.loading}
                  testID={`${testIDPrefix}-input`}
                />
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
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  keyboard: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.lg,
    maxHeight: '92%',
    minHeight: 320,
    width: '100%',
  },
  scrollBody: {
    gap: 12,
    paddingBottom: 4,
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
  row: { flexDirection: 'row', gap: 10, marginTop: 8 },
});
