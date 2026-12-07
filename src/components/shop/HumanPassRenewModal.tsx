/**
 * Renovación de `x-cs` (humanPass) con captcha SVG cuando la API exige HUMAN_PASS_REQUIRED.
 */

import React, { useEffect, useRef, useState } from 'react';
import { Alert, Modal, StyleSheet, Text, View } from 'react-native';
import { useAuth } from '../../auth/AuthContext';
import { shouldReloadCaptcha } from '../../auth/authNavigation';
import { useCaptcha } from '../../hooks/useCaptcha';
import { t, userErrorMessage } from '../../i18n';
import { colors, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { SvgCaptchaBox } from '../auth/SvgCaptchaBox';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';

type Props = {
  visible: boolean;
  onClose: () => void;
  onRenewed: () => void;
  message?: string;
};

export function HumanPassRenewModal({ visible, onClose, onRenewed, message }: Props) {
  const { renewHumanPass } = useAuth();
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
        <View style={styles.card}>
          <Text style={styles.title}>{t('human_pass_title')}</Text>
          <Text style={styles.desc}>{message ?? t('human_pass_renew_hint')}</Text>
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
            <Button variant="outline" onPress={onClose} style={{ flex: 1 }}>
              {t('cancel')}
            </Button>
            <Button
              onPress={() => void submit()}
              loading={busy}
              style={{ flex: 1 }}
              testID="human-pass-submit"
            >
              {t('human_pass_renew')}
            </Button>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    padding: spacing.lg,
    gap: 12,
  },
  title: { fontFamily: fonts.bold, fontSize: 18, color: colors.foreground },
  desc: { fontFamily: fonts.regular, fontSize: 13, color: colors.mutedForeground, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 10, marginTop: 4 },
});
