/**
 * Renovación UX de `x-cs` (humanPass) con captcha SVG (P10.5).
 * Se abre ante HUMAN_PASS_REQUIRED / renewHumanPass sin degradar PoP/attest.
 */

import React, { useEffect, useRef, useState, useMemo } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAuth } from '../../auth/AuthContext';
import { shouldReloadCaptcha } from '../../auth/authNavigation';
import { useCaptcha } from '../../hooks/useCaptcha';
import { t, userErrorMessage } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { SvgCaptchaBox } from '../auth/SvgCaptchaBox';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Label } from '../ui/Label';

type Props = {
  visible: boolean;
  onClose: () => void;
  onRenewed: () => void;
  message?: string;
};

export function HumanPassRenewModal({ visible, onClose, onRenewed, message }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { renewHumanPass } = useAuth();
  // purpose=login: público en backend; humanPassRenew exige JWT aparte (x-cs rota con captcha).
  const captcha = useCaptcha('login', visible);
  const [busy, setBusy] = useState(false);
  // Callbacks vía ref: el intento silencioso debe correr una vez por apertura, no por render.
  const onCloseRef = useRef(onClose);
  const onRenewedRef = useRef(onRenewed);
  onCloseRef.current = onClose;
  onRenewedRef.current = onRenewed;

  const submit = async () => {
    if (busy) return;
    if (!captcha.captchaId || !captcha.captchaAnswer.trim()) {
      Alert.alert(t('captcha_label'), t('captcha_required'));
      return;
    }
    setBusy(true);
    try {
      // renewHumanPass ya intenta silent (flag §7.3) y cae al captcha.
      await renewHumanPass(captcha.captchaId, captcha.captchaAnswer.trim());
      onRenewed();
      onClose();
    } catch (err) {
      if (shouldReloadCaptcha(err)) await captcha.reload();
      Alert.alert(t('human_pass_title'), userErrorMessage(err, 'human_pass_failed'));
    } finally {
      setBusy(false);
    }
  };

  // Al abrir: si el flag silencioso está activo, intentar sin UI de captcha.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    (async () => {
      try {
        const { trySilentHumanPassRenew } = await import('../../api/auth');
        const hp = await trySilentHumanPassRenew();
        if (!cancelled && hp) {
          onRenewedRef.current();
          onCloseRef.current();
        }
      } catch {
        // Seguir con captcha.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible]);

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
          style={styles.keyboard}
        >
          <View style={styles.card} testID="human-pass-renew-modal">
            <ScrollView
              keyboardShouldPersistTaps="handled"
              bounces={false}
              contentContainerStyle={styles.scrollBody}
            >
              <Text style={styles.title}>{t('human_pass_title')}</Text>
              <Text style={styles.desc}>{message ?? t('human_pass_renew_hint')}</Text>
              <Label>{t('captcha_label')}</Label>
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
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="oneTimeCode"
                spellCheck={false}
                keyboardType="visible-password"
                importantForAutofill="no"
                editable={!busy && !captcha.loading}
                testID="human-pass-captcha-input"
              />
              <View style={styles.row}>
                <Button variant="outline" onPress={onClose} disabled={busy} style={{ flex: 1 }}>
                  {t('cancel')}
                </Button>
                <Button
                  onPress={() => void submit()}
                  loading={busy}
                  disabled={busy || captcha.loading || !captcha.captchaId}
                  style={{ flex: 1 }}
                  testID="human-pass-submit"
                >
                  {t('human_pass_renew')}
                </Button>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  keyboard: { width: '100%' },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.lg,
    maxHeight: '90%',
  },
  scrollBody: { gap: 12 },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.foreground },
  desc: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
}
