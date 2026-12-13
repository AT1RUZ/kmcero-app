/**
 * Banner persistente si `emailVerified === false` (P5.1).
 * Paridad web `email-verification-banner.tsx` — no bloquea navegación; compra ya gated.
 * Montar debajo de `ShopHeader` en cada tab (no en el shell por encima del header).
 */

import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { resendVerificationEmailDetailed } from '../../api/auth';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../ui/Button';
import { t, userErrorMessage } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { diag, diagErrorFields, logError } from '../../telemetry/logger';
import type { ColorTokens } from '../../theme/colors';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import type { NavigateFn } from '../../navigation/types';

type Props = {
  onNavigate: NavigateFn;
};

export function EmailVerificationBanner({ onNavigate }: Props) {
  const { user, emailVerified, status, hasToken } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [resending, setResending] = useState(false);

  const authenticated = status === 'authenticated' && hasToken;
  const visible = authenticated && !emailVerified;
  const email = typeof user?.email === 'string' ? user.email : null;

  if (!visible) return null;

  const onResend = async () => {
    if (resending) return;
    setResending(true);
    try {
      const result = await resendVerificationEmailDetailed();
      diag('auth', 'email banner resend result', {
        success: result.success,
        message: result.message,
      });
      if (result.success) {
        showMessageToast(t('email_banner_resend_ok_body'), 'success');
      } else {
        showMessageToast(result.message ?? t('email_banner_resend_fail_title'), 'error');
      }
    } catch (err) {
      logError(err, 'gates.email.resend');
      diag('auth', 'email banner resend FAIL', diagErrorFields(err));
      showMessageToast(userErrorMessage(err, 'email_banner_resend_fail_title'), 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <View
      style={styles.banner}
      accessibilityRole="alert"
      testID="email-verification-banner"
    >
      <View style={styles.accentBar} />
      <View style={styles.iconWrap}>
        <Ionicons name="mail-unread-outline" size={22} color={colors.accent} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.title}>{t('email_banner_title')}</Text>
        <Text style={styles.body}>
          {email ? t('email_banner_body_with_email', { email }) : t('email_banner_body')}
        </Text>
        <View style={styles.actions}>
          <Button
            variant="accent"
            size="sm"
            onPress={() => onNavigate('verificarEmail', email ? { email } : undefined)}
            testID="email-banner-verify"
            accessibilityLabel={t('email_banner_verify_cta')}
            style={styles.cta}
          >
            {t('email_banner_verify_cta')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onPress={() => void onResend()}
            loading={resending}
            disabled={resending}
            testID="email-banner-resend"
            accessibilityLabel={t('email_banner_resend_cta')}
            style={styles.secondaryCta}
          >
            {resending ? t('email_banner_resending') : t('email_banner_resend_cta')}
          </Button>
        </View>
      </View>
    </View>
  );
}

function createStyles(colors: ColorTokens, isDark: boolean) {
  return StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: spacing.sm,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.md,
      backgroundColor: isDark ? 'rgba(247, 113, 33, 0.16)' : '#FFF4ED',
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: isDark ? 'rgba(247, 113, 33, 0.45)' : '#F5C9A8',
    },
    accentBar: {
      width: 4,
      borderRadius: radius.sm,
      backgroundColor: colors.accent,
      alignSelf: 'stretch',
    },
    iconWrap: {
      width: 36,
      height: 36,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: isDark ? 'rgba(247, 113, 33, 0.22)' : '#FFE4D1',
      marginTop: 2,
    },
    copy: { flex: 1, gap: 4 },
    title: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
    },
    body: {
      fontFamily: fonts.regular,
      fontSize: 13,
      lineHeight: 18,
      color: colors.mutedForeground,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      flexWrap: 'wrap',
      gap: spacing.sm,
      marginTop: spacing.sm,
    },
    cta: {
      minWidth: 108,
    },
    secondaryCta: {
      minWidth: 120,
    },
  });
}
