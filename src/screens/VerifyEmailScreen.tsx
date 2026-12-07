import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  getCachedUser,
  resendVerificationEmail,
  verificationEmailStatus,
  verifyEmail,
} from '../api/auth';
import { authErrorMessage } from '../auth/authNavigation';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { t } from '../i18n';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { colors } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['verificarEmail'];
};

type StatusKind = 'idle' | 'verifying' | 'verified' | 'pending' | 'error';

export function VerifyEmailScreen({ onNavigate, params }: Props) {
  const [status, setStatus] = useState<StatusKind>('idle');
  const [message, setMessage] = useState(() => t('email_verify_hint'));
  const [email, setEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const st = await verificationEmailStatus();
      setEmail(st.email ?? null);
      if (st.verified) {
        setStatus('verified');
        setMessage('Tu correo ya está verificado. Puedes continuar a la tienda.');
      } else {
        setStatus('pending');
        setMessage('Aún no hemos confirmado tu correo. Revisa el enlace o reenvía el mensaje.');
      }
    } catch {
      const user = await getCachedUser();
      if (user?.email) setEmail(user.email);
      if (user?.emailVerified) {
        setStatus('verified');
        setMessage('Tu correo ya está verificado.');
      } else {
        setStatus('pending');
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = params?.token?.trim();
      if (token) {
        setStatus('verifying');
        setMessage('Verificando enlace…');
        try {
          await verifyEmail(token);
          if (!cancelled) {
            setStatus('verified');
            setMessage('Correo verificado correctamente.');
          }
        } catch (err) {
          if (!cancelled) {
            setStatus('error');
            setMessage(authErrorMessage(err));
          }
        }
      }
      if (!cancelled) await refreshStatus();
    })();
    return () => {
      cancelled = true;
    };
  }, [params?.token, refreshStatus]);

  const onResend = async () => {
    setResending(true);
    try {
      await resendVerificationEmail();
      Alert.alert('Enviado', 'Si tu sesión es válida, te enviamos otro correo de verificación.');
      await refreshStatus();
    } catch (err) {
      Alert.alert('No se pudo reenviar', authErrorMessage(err));
    } finally {
      setResending(false);
    }
  };

  const statusColor =
    status === 'verified' ? colors.success : status === 'error' ? colors.destructive : colors.accent;
  const statusIcon =
    status === 'verified'
      ? 'checkmark-circle'
      : status === 'error'
        ? 'alert-circle'
        : status === 'verifying'
          ? 'hourglass-outline'
          : 'mail-outline';

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.wrap}>
        <Card>
          <CardHeader>
            <Ionicons name="mail-outline" size={40} color={colors.accent} />
            <Text style={styles.title}>{t('email_verify_title')}</Text>
            <Text style={styles.desc}>{message}</Text>
            {email ? <Text style={styles.email}>{email}</Text> : null}
          </CardHeader>
          <CardContent>
            <View style={styles.status}>
              <Ionicons name={statusIcon} size={28} color={statusColor} />
              <Text style={[styles.statusText, { color: statusColor }]}>
                {status === 'verified'
                  ? 'Verificado'
                  : status === 'verifying'
                    ? 'Verificando…'
                    : status === 'error'
                      ? 'Error'
                      : 'Pendiente'}
              </Text>
            </View>
            {status === 'verified' ? (
              <Button onPress={() => onNavigate('shop')}>Ir a la tienda</Button>
            ) : (
              <>
                <Button variant="outline" onPress={() => void refreshStatus()}>
                  Comprobar estado
                </Button>
                <Button onPress={() => void onResend()} loading={resending}>
                  Reenviar correo
                </Button>
              </>
            )}
            <Button variant="ghost" onPress={() => onNavigate('login')}>
              Volver al login
            </Button>
          </CardContent>
        </Card>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  wrap: {
    flex: 1,
    justifyContent: 'center',
    padding: spacing.lg,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 22,
    color: colors.foreground,
    textAlign: 'center',
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
    lineHeight: 20,
  },
  email: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.foreground,
    textAlign: 'center',
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 8,
  },
  statusText: {
    fontFamily: fonts.medium,
    fontSize: 14,
  },
});
