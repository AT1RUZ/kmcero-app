import { useTheme } from '../theme/ThemeProvider';
import React, { useEffect, useState, useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getBanStatus } from '../api/auth';
import type { BanStatusResponse } from '../api/types';
import { Button } from '../components/ui/Button';
import { t } from '../i18n';
import { showMessageToast } from '../lib/feedback';
import {
  buildSupportMailtoUrl,
  getSupportEmail,
  parseBanContact,
  pickSupportEmail,
} from '../lib/support/contactSupport';
import { logError } from '../telemetry/logger';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { type ColorTokens, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['cuentaSuspendida'];
};

function resolveTelegram(contact: unknown): string | undefined {
  const parsed = parseBanContact(contact);
  return parsed.telegramUrl ?? undefined;
}

export function BannedScreen({ onNavigate, params }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [ban, setBan] = useState<BanStatusResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const st = await getBanStatus({ withAuth: false });
        if (!cancelled && st.banned) setBan(st);
      } catch {
        // Mantener params de navegación si la API falla.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const reason = ban?.reason ?? params?.reason ?? t('banned_reason_default');
  const permanent = ban?.permanent ?? params?.permanent;
  const expiresAt = ban?.expiresAt ?? params?.expiresAt;
  const contact = ban?.contact ?? params?.contact;
  const telegram = resolveTelegram(contact);
  const supportEmail = pickSupportEmail(
    parseBanContact(contact).adminEmail,
    process.env.EXPO_PUBLIC_SUPPORT_EMAIL,
  );
  const accountEmail = typeof ban?.email === 'string' ? ban.email.trim() : '';

  const openTelegram = () => {
    if (!telegram) return;
    void Linking.openURL(telegram).catch((err) => {
      logError(err, 'banned.telegram');
      showMessageToast(t('contacts_open_failed'), 'error');
    });
  };

  const openAppealEmail = () => {
    const email = supportEmail ?? getSupportEmail();
    if (!email) {
      showMessageToast(t('contacts_email_missing'), 'info');
      return;
    }
    const emailPart = accountEmail
      ? t('banned_appeal_email_part', { email: accountEmail })
      : '';
    const body = t('banned_appeal_body', { emailPart, reason });
    const mailto = buildSupportMailtoUrl(email, t('banned_appeal_subject'), body);
    void Linking.openURL(mailto).catch((err) => {
      logError(err, 'banned.mailto');
      showMessageToast(t('contacts_open_failed'), 'error');
    });
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="ban" size={36} color={colors.destructive} />
        </View>
        <Text style={styles.title}>{t('banned_title')}</Text>
        <Text style={styles.subtitle}>
          {permanent ? t('banned_subtitle_permanent') : t('banned_subtitle_temporary')}
        </Text>
        <View style={styles.reasonBox}>
          <Text style={styles.reasonLabel}>{t('banned_reason_label')}</Text>
          <Text style={styles.reason}>{reason}</Text>
          {expiresAt && !permanent ? (
            <Text style={styles.expires}>{t('banned_expires', { date: expiresAt })}</Text>
          ) : null}
        </View>
        {telegram ? (
          <Button variant="outline" onPress={openTelegram} testID="banned-telegram">
            {t('contact_support')}
          </Button>
        ) : null}
        <Button variant="outline" onPress={openAppealEmail} testID="banned-email">
          {t('banned_appeal_email')}
        </Button>
        <Button onPress={() => onNavigate('login')}>{t('back_to_login')}</Button>
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.background,
      justifyContent: 'center',
      padding: spacing.lg,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing['2xl'],
      gap: 12,
      alignItems: 'center',
      maxWidth: 420,
      width: '100%',
      alignSelf: 'center',
    },
    iconWrap: {
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: 'rgba(196,60,44,0.1)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      fontFamily: fonts.bold,
      fontSize: 22,
      color: colors.foreground,
      textAlign: 'center',
    },
    subtitle: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.mutedForeground,
      textAlign: 'center',
      lineHeight: 20,
    },
    reasonBox: {
      width: '100%',
      backgroundColor: colors.secondary,
      borderRadius: radius.md,
      padding: 12,
      marginVertical: 4,
    },
    reasonLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.mutedForeground,
      marginBottom: 4,
    },
    reason: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.foreground,
    },
    expires: {
      marginTop: 6,
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
    },
  });
}
