/**
 * Canal B: formulario in-app → POST /api/contact (SMTP al admin).
 * Captcha SVG + x-dp + mobile:true. Regenera captcha tras cualquier fallo.
 */

import React, { useMemo, useRef, useState } from 'react';
import { Keyboard, StyleSheet, Text, View } from 'react-native';
import { isValidRecoveryEmail } from '../../api/auth';
import { submitContactMessage } from '../../api/contact';
import { ApiError } from '../../api/errors';
import { useAuth } from '../../auth/AuthContext';
import { SvgCaptchaBox } from '../auth/SvgCaptchaBox';
import { useCaptcha } from '../../hooks/useCaptcha';
import { t, userErrorMessage } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { logError } from '../../telemetry/logger';
import { type ColorTokens, radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Label } from '../ui/Label';

type Props = {
  /** Prefill opcional (p. ej. email de sesión). */
  defaultEmail?: string;
  defaultName?: string;
};

const MESSAGE_MIN = 5;
const MESSAGE_MAX = 5000;
const NAME_MAX = 100;

export function SupportContactForm({ defaultEmail = '', defaultName = '' }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user } = useAuth();
  const captcha = useCaptcha('contact', true);

  const [name, setName] = useState(defaultName || user?.name?.trim() || '');
  const [email, setEmail] = useState(defaultEmail || user?.email?.trim() || '');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const onSubmit = async () => {
    if (submittingRef.current) return;
    Keyboard.dismiss();

    const normalizedEmail = email.trim().toLowerCase();
    const trimmedMessage = message.trim();
    const trimmedName = name.trim();

    if (!normalizedEmail) {
      const msg = t('contact_form_email_required');
      setFormError(msg);
      showMessageToast(msg, 'info');
      return;
    }
    if (!isValidRecoveryEmail(normalizedEmail)) {
      const msg = t('contact_form_email_invalid');
      setFormError(msg);
      showMessageToast(msg, 'info');
      return;
    }
    if (trimmedMessage.length < MESSAGE_MIN) {
      const msg = t('contact_form_message_short');
      setFormError(msg);
      showMessageToast(msg, 'info');
      return;
    }
    if (trimmedMessage.length > MESSAGE_MAX) {
      const msg = t('contact_form_message_long');
      setFormError(msg);
      showMessageToast(msg, 'info');
      return;
    }
    if (trimmedName.length > NAME_MAX) {
      const msg = t('contact_form_name_long');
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
      await submitContactMessage({
        email: normalizedEmail,
        name: trimmedName || undefined,
        message: trimmedMessage,
        svgCaptchaId: captcha.captchaId,
        svgCaptchaAnswer: captcha.captchaAnswer.trim(),
      });
      setMessage('');
      showMessageToast(t('contact_form_success'), 'success');
    } catch (err) {
      logError(err, 'contact.form');
      const msg =
        err instanceof ApiError && err.userFacing && err.message.trim()
          ? err.message
          : userErrorMessage(err, 'contact_form_failed');
      setFormError(msg);
      showMessageToast(msg, 'error');
    } finally {
      try {
        await captcha.reload();
      } catch {
        // toast de carga captcha ya lo gestiona useCaptcha
      }
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.wrap} testID="support-contact-form">
      <View style={styles.card}>
        <Text style={styles.title}>{t('contact_form_title')}</Text>
        <Text style={styles.hint}>{t('contact_form_intro')}</Text>

        <View style={styles.field}>
          <Label>{t('contact_form_name')}</Label>
          <Input
            value={name}
            onChangeText={setName}
            placeholder={t('contact_form_name_placeholder')}
            autoCapitalize="words"
            editable={!submitting}
            testID="contact-form-name"
          />
        </View>

        <View style={styles.field}>
          <Label>{t('contact_form_email')}</Label>
          <Input
            value={email}
            onChangeText={setEmail}
            placeholder={t('contact_form_email_placeholder')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            editable={!submitting}
            testID="contact-form-email"
          />
        </View>

        <View style={styles.field}>
          <Label>{t('contact_form_message')}</Label>
          <Input
            value={message}
            onChangeText={setMessage}
            placeholder={t('contact_form_message_placeholder')}
            multiline
            textAlignVertical="top"
            style={styles.messageInput}
            editable={!submitting}
            testID="contact-form-message"
          />
        </View>

        <View style={styles.captchaBox}>
          <Text style={styles.captchaLabel}>{t('captcha_label')}</Text>
          <SvgCaptchaBox
            svg={captcha.captchaSvg}
            loading={captcha.loading}
            onRefresh={() => {
              void captcha.reload();
            }}
          />
          <Input
            value={captcha.captchaAnswer}
            onChangeText={captcha.setCaptchaAnswer}
            placeholder={t('captcha_placeholder')}
            autoCapitalize="characters"
            autoCorrect={false}
            editable={!submitting && !captcha.loading}
            testID="contact-form-captcha"
          />
        </View>

        {formError ? (
          <Text style={styles.error} testID="contact-form-error">
            {formError}
          </Text>
        ) : null}

        <Button
          onPress={() => {
            void onSubmit();
          }}
          disabled={submitting || captcha.loading}
          testID="contact-form-submit"
        >
          {submitting ? t('contact_form_sending') : t('contact_form_submit')}
        </Button>
      </View>

      <Text style={styles.mailAlt} testID="contact-form-mail-alt">
        {t('contact_form_mail_alt')}
      </Text>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: { gap: 10 },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      gap: 12,
    },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 16,
      color: colors.foreground,
    },
    hint: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
      marginBottom: 2,
    },
    field: { gap: 6 },
    messageInput: {
      minHeight: 110,
      paddingTop: 10,
    },
    captchaBox: { gap: 8 },
    captchaLabel: {
      fontFamily: fonts.medium,
      fontSize: 13,
      color: colors.foreground,
    },
    error: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.destructive,
      lineHeight: 18,
    },
    mailAlt: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
      paddingHorizontal: 2,
    },
  });
}
