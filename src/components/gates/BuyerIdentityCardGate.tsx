import { useTheme } from '../../theme/ThemeProvider';
/**
 * Gate bloqueante de carnet (P5.2). No se cierra sin CI o logout.
 * Paridad web `buyer-identity-card-gate.tsx`.
 */

import React, { useState, useMemo } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isCubanIdCardFormat } from '../../api/addressValidation';
import { setBuyerIdentityCard } from '../../api/buyerIdentity';
import { useAuth } from '../../auth/AuthContext';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { t, userErrorMessage } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { logError } from '../../telemetry/logger';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  visible: boolean;
  /** Tras guardar CI con éxito (p. ej. refrescar me / continuar avisos). */
  onCompleted: () => void;
};

export function BuyerIdentityCardGate({ visible, onCompleted }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { logout, refreshMe } = useAuth();
  const [carnet, setCarnet] = useState('');
  const [busy, setBusy] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const submit = async () => {
    if (busy || loggingOut) return;
    const digits = carnet.replace(/\D/g, '');
    if (!isCubanIdCardFormat(digits)) {
      showMessageToast(t('address_carnet_invalid'), 'info');
      return;
    }
    setBusy(true);
    try {
      await setBuyerIdentityCard(digits);
      await refreshMe().catch(() => null);
      setCarnet('');
      onCompleted();
    } catch (err) {
      logError(err, 'gates.ci.submit');
      showMessageToast(userErrorMessage(err, 'ci_gate_failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const onLogout = async () => {
    if (busy || loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } catch (err) {
      logError(err, 'gates.ci.logout');
      showMessageToast(userErrorMessage(err, 'error_generic'), 'error');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={() => {
        /* No descartable: solo CI o logout. */
      }}
    >
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.card} testID="buyer-identity-card-gate">
          <Ionicons name="id-card-outline" size={40} color={colors.accent} />
          <Text style={styles.title}>{t('ci_gate_title')}</Text>
          <Text style={styles.desc}>{t('ci_gate_body')}</Text>
          <Text style={styles.label}>{t('address_carnet')}</Text>
          <Input
            value={carnet}
            onChangeText={(v) => setCarnet(v.replace(/\D/g, '').slice(0, 11))}
            placeholder={t('address_carnet_placeholder')}
            keyboardType="number-pad"
            maxLength={11}
            editable={!busy && !loggingOut}
            testID="ci-gate-input"
            autoComplete="off"
            textContentType="none"
          />
          <Button
            onPress={() => void submit()}
            loading={busy}
            disabled={loggingOut}
            testID="ci-gate-submit"
          >
            {t('ci_gate_submit')}
          </Button>
          <Button
            variant="outline"
            onPress={() => void onLogout()}
            loading={loggingOut}
            disabled={busy}
            testID="ci-gate-logout"
          >
            {t('ci_gate_logout')}
          </Button>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: spacing.sm,
    maxWidth: 420,
    width: '100%',
    alignSelf: 'center',
  },
  title: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: colors.foreground,
  },
  desc: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.mutedForeground,
    lineHeight: 19,
    marginBottom: 4,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.foreground,
  },
});
}
