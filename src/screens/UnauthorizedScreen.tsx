import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { getBanStatus } from '../api/auth';
import { banParamsFromStatus } from '../auth/authNavigation';
import { Button } from '../components/ui/Button';
import { t } from '../i18n';
import { NavigateFn } from '../navigation/types';
import { useTheme } from '../theme/ThemeProvider';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = { onNavigate: NavigateFn };

/**
 * Sesión inválida / 401. Consulta ban-status (sin Bearer) por si el bloqueo es de IP/cuenta
 * visible públicamente; si `banned`, redirige a cuenta suspendida.
 */
export function UnauthorizedScreen({ onNavigate }: Props) {
  const { colors } = useTheme();
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const ban = await getBanStatus({ withAuth: false });
        if (!cancelled && ban.banned) {
          onNavigate('cuentaSuspendida', banParamsFromStatus(ban));
          return;
        }
      } catch {
        // Continuar en esta pantalla.
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [onNavigate]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={styles.wrap}>
        <Ionicons name="shield-outline" size={48} color={colors.warning} />
        <Text style={[styles.title, { color: colors.foreground }]}>
          {t('unauthorized_title')}
        </Text>
        <Text style={[styles.desc, { color: colors.mutedForeground }]}>
          {checking ? t('unauthorized_checking') : t('unauthorized_hint')}
        </Text>
        <View style={styles.actions}>
          <Button variant="outline" onPress={() => onNavigate('shop')}>
            {t('go_home')}
          </Button>
          <Button onPress={() => onNavigate('login')}>{t('login_action')}</Button>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing['2xl'],
    gap: 12,
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 24,
    textAlign: 'center',
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 14,
    textAlign: 'center',
    maxWidth: 360,
    lineHeight: 20,
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
});
