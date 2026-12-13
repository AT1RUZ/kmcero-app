import { useTheme } from '../theme/ThemeProvider';
import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  getCachedUser,
  requestVerificationEmailIfNeeded,
  resendVerificationEmailDetailed,
  verificationEmailStatus,
  verifyEmail,
} from '../api/auth';
import { authErrorMessage } from '../auth/authNavigation';
import { Button } from '../components/ui/Button';
import { Card, CardContent, CardHeader } from '../components/ui/Card';
import { t, userErrorMessage } from '../i18n';
import { showMessageToast } from '../lib/feedback';
import { NavigateFn, ScreenParams } from '../navigation/types';
import { diag, diagErrorFields, logError } from '../telemetry/logger';
import type { ColorTokens } from '../theme/colors';
import { fonts } from '../theme/typography';
import { spacing } from '../theme/spacing';

type Props = {
  onNavigate: NavigateFn;
  params?: ScreenParams['verificarEmail'];
};

type StatusKind = 'idle' | 'verifying' | 'verified' | 'pending' | 'error';

export function VerifyEmailScreen({ onNavigate, params }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [status, setStatus] = useState<StatusKind>('idle');
  const [message, setMessage] = useState(() => t('email_verify_hint'));
  const [email, setEmail] = useState<string | null>(() => {
    const fromParams = params?.email?.trim();
    return fromParams ? fromParams : null;
  });
  const [resending, setResending] = useState(false);

  const refreshStatus = useCallback(async () => {
    try {
      const st = await verificationEmailStatus();
      setEmail(st.email ?? null);
      if (st.verified) {
        setStatus('verified');
        setMessage(t('email_verify_already'));
      } else {
        setStatus('pending');
        setMessage(t('email_verify_pending_msg'));
      }
    } catch {
      const user = await getCachedUser();
      if (user?.email) setEmail(user.email);
      if (user?.emailVerified) {
        setStatus('verified');
        setMessage(t('email_verify_already_short'));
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
        setMessage(t('email_verify_checking_link'));
        try {
          await verifyEmail(token);
          if (!cancelled) {
            setStatus('verified');
            setMessage(t('email_verify_success'));
          }
        } catch (err) {
          if (!cancelled) {
            setStatus('error');
            setMessage(authErrorMessage(err));
          }
        }
      } else {
        // Llegada desde el alta o desde el banner con la cuenta sin verificar:
        // garantiza que el correo se solicite (throttle local de 5 min).
        void requestVerificationEmailIfNeeded().catch(() => undefined);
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
      const result = await resendVerificationEmailDetailed();
      diag('auth', 'verifyEmail resend result', {
        success: result.success,
        message: result.message,
      });
      if (result.success) {
        showMessageToast(t('email_verify_resent_body'), 'success');
      } else {
        // El servidor respondió `success: false` (cooldown, SMTP, etc.).
        showMessageToast(result.message ?? t('email_verify_resend_failed'), 'error');
      }
      await refreshStatus();
    } catch (err) {
      logError(err, 'verifyEmail.resend');
      diag('auth', 'verifyEmail resend FAIL', diagErrorFields(err));
      showMessageToast(userErrorMessage(err, 'email_verify_resend_failed'), 'error');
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

  const statusLabel =
    status === 'verified'
      ? t('email_verify_status_verified')
      : status === 'verifying'
        ? t('email_verify_status_verifying')
        : status === 'error'
          ? t('email_verify_status_error')
          : t('email_verify_status_pending');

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
              <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
            </View>
            {status === 'verified' ? (
              <Button onPress={() => onNavigate('shop')}>{t('back_to_shop')}</Button>
            ) : (
              <>
                <Button variant="outline" onPress={() => void refreshStatus()}>
                  {t('email_verify_check_status')}
                </Button>
                <Button onPress={() => void onResend()} loading={resending}>
                  {t('email_verify_resend')}
                </Button>
              </>
            )}
            <Button variant="ghost" onPress={() => onNavigate('login')}>
              {t('back_to_login')}
            </Button>
          </CardContent>
        </Card>
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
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
}
