import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getAccessBlockStatus } from '../api/auth';
import { Button } from '../components/ui/Button';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { colors, radius } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['accesoRestringido'];
};

export function AccessBlockedScreen({ onNavigate, params }: Props) {
  const [subtitle, setSubtitle] = useState(
    'Has llegado al límite de uso permitido por ahora. No es un bloqueo de cuenta.',
  );
  const [telegramUrl, setTelegramUrl] = useState(params?.contact?.telegramUrl);
  const [siteName, setSiteName] = useState(params?.contact?.siteName);
  const [retryLabel, setRetryLabel] = useState(
    params?.retryAfterSec != null ? `Reintento sugerido en ~${params.retryAfterSec}s` : null,
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const st = await getAccessBlockStatus();
        if (cancelled) return;
        if (st.notice != null) {
          const notice =
            typeof st.notice === 'string' ? st.notice : JSON.stringify(st.notice);
          setSubtitle(notice);
        }
        if (st.contact?.telegramUrl) setTelegramUrl(st.contact.telegramUrl);
        if (st.contact?.siteName) setSiteName(st.contact.siteName);
        if (!st.blocked && !params) {
          setSubtitle('No hay bloqueo activo en este momento.');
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

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.card}>
        <View style={styles.iconWrap}>
          <Ionicons name="speedometer-outline" size={36} color="#D97706" />
        </View>
        <Text style={styles.title}>Demasiadas peticiones</Text>
        <Text style={styles.subtitle}>{subtitle}</Text>
        {siteName ? <Text style={styles.site}>{siteName}</Text> : null}
        {retryLabel ? <Text style={styles.countdown}>{retryLabel}</Text> : null}
        {telegramUrl ? (
          <Button variant="outline" onPress={() => void Linking.openURL(telegramUrl)}>
            Contactar soporte
          </Button>
        ) : null}
        <Button variant="outline" onPress={() => onNavigate('shop')}>
          Volver a la tienda
        </Button>
        <Button onPress={() => onNavigate('login')}>Ir al login</Button>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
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
    backgroundColor: '#FEF3C7',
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
    color: '#92400E',
    marginVertical: 4,
  },
});
