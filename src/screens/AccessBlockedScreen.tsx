import { useTheme } from '../theme/ThemeProvider';
import React, { useEffect, useState, useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getAccessBlockStatus } from '../api/auth';
import { Button } from '../components/ui/Button';
import { t } from '../i18n';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { logError } from '../telemetry/logger';
import { type ColorTokens, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['accesoRestringido'];
};

/** El aviso del servidor puede ser texto o un objeto `{ message | text | body }`; nunca se muestra JSON. */
export function noticeText(notice: unknown): string | null {
  if (typeof notice === 'string') return notice.trim() || null;
  if (notice && typeof notice === 'object') {
    const o = notice as Record<string, unknown>;
    for (const key of ['message', 'text', 'body', 'title']) {
      const v = o[key];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
  }
  return null;
}

export function AccessBlockedScreen({ onNavigate, params }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [subtitle, setSubtitle] = useState(t('access_blocked_default'));
  const [telegramUrl, setTelegramUrl] = useState(params?.contact?.telegramUrl);
  const [siteName, setSiteName] = useState(params?.contact?.siteName);
  const [retryLabel, setRetryLabel] = useState(
    params?.retryAfterSec != null
      ? t('access_blocked_retry', { seconds: params.retryAfterSec })
      : null,
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const st = await getAccessBlockStatus();
        if (cancelled) return;
        const notice = noticeText(st.notice);
        if (notice) setSubtitle(notice);
        if (st.contact?.telegramUrl) setTelegramUrl(st.contact.telegramUrl);
        if (st.contact?.siteName) setSiteName(st.contact.siteName);
        if (!st.blocked && !params) {
          setSubtitle(t('access_blocked_none'));
          setRetryLabel(null);
        }
      } catch {
        // Mantener copy por defecto / params.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [params]);

  const safeTelegram = telegramUrl && /^https:\/\//i.test(telegramUrl) ? telegramUrl : null;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="speedometer-outline" size={36} color="#D97706" />
        </View>
        <Text style={styles.title}>{t('access_blocked_heading')}</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        {siteName ? <Text style={styles.site}>{siteName}</Text> : null}
        {retryLabel ? <Text style={styles.countdown}>{retryLabel}</Text> : null}
        {safeTelegram ? (
          <Button
            variant="outline"
            onPress={() => {
              Linking.openURL(safeTelegram).catch((err) => logError(err, 'accessBlocked.openUrl'));
            }}
          >
            {t('contact_support')}
          </Button>
        ) : null}
        <Button variant="outline" onPress={() => onNavigate('shop')}>
          {t('back_to_shop')}
        </Button>
        <Button onPress={() => onNavigate('login')}>{t('go_to_login')}</Button>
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
    backgroundColor: colors.secondary,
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
  site: {
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.foreground,
  },
  countdown: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.warning,
    marginVertical: 4,
  },
});
}
