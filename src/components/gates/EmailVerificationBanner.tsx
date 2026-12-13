/**
 * Banner persistente si `emailVerified === false` (P5.1).
 * Paridad web `email-verification-banner.tsx` — no bloquea navegación; compra ya gated.
 */

import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { resendVerificationEmail } from '../../api/auth';
import { authErrorMessage } from '../../auth/authNavigation';
import { t } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { logError } from '../../telemetry/logger';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import type { NavigateFn } from '../../navigation/types';

type Props = {
  visible: boolean;
  email?: string | null;
  onNavigate: NavigateFn;
};

export function EmailVerificationBanner({ visible, email, onNavigate }: Props) {
  const { colors } = useTheme();
  const [resending, setResending] = useState(false);

  if (!visible) return null;

  const onResend = async () => {
    if (resending) return;
    setResending(true);
    try {
      await resendVerificationEmail();
      showMessageToast(t('email_banner_resend_ok_body'), 'success');
    } catch (err) {
      logError(err, 'gates.email.resend');
      showMessageToast(authErrorMessage(err), 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: colors.warning,
          borderBottomColor: colors.border,
        },
      ]}
      accessibilityRole="alert"
      testID="email-verification-banner"
    >
      <Ionicons name="mail-unread-outline" size={20} color={colors.accentForeground} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.primary }]}>{t('email_banner_title')}</Text>
        <Text style={[styles.body, { color: colors.primary }]}>
          {email ? t('email_banner_body_with_email', { email }) : t('email_banner_body')}
        </Text>
        <View style={styles.actions}>
          <Pressable
            onPress={() => onNavigate('verificarEmail')}
            accessibilityRole="button"
            accessibilityLabel={t('email_banner_verify_cta')}
            testID="email-banner-verify"
            hitSlop={8}
          >
            <Text style={[styles.link, { color: colors.primary }]}>
              {t('email_banner_verify_cta')}
            </Text>
          </Pressable>
          <Text style={[styles.sep, { color: colors.primary }]}>·</Text>
          <Pressable
            onPress={() => void onResend()}
            disabled={resending}
            accessibilityRole="button"
            accessibilityLabel={t('email_banner_resend_cta')}
            testID="email-banner-resend"
            hitSlop={8}
          >
            <Text
              style={[
                styles.link,
                { color: colors.primary },
                resending && styles.linkDisabled,
              ]}
            >
              {resending ? t('email_banner_resending') : t('email_banner_resend_cta')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  copy: { flex: 1, gap: 2 },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 13,
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 4,
  },
  link: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  linkDisabled: { opacity: 0.6 },
  sep: {
    fontFamily: fonts.regular,
    fontSize: 12,
    opacity: 0.7,
  },
});
