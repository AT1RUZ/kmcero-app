import { useTheme } from '../../theme/ThemeProvider';
/**
 * Tras un único POST pay: muestra QR/payload, abre TM y hace poll de status (cancelable).
 * Persiste la sesión activa; al volver a foreground fuerza un poll inmediato.
 */

import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import {
  ActivityIndicator,
  AppState,
  type AppStateStatus,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { openTransfermovilWithPayload } from '../../api/openTransfermovil';
import { clearActiveTmPay, persistActiveTmPay, waitTransfermovilPaid } from '../../api/purchase';
import type { ClientPayResponse, TransfermovilLocalStatus } from '../../api/types';
import { formatDateTime, formatMoney, paymentStatusLabel, t } from '../../i18n';
import { MaytechTextPrimary, type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';

type Props = {
  visible: boolean;
  pay: ClientPayResponse | null;
  /** Caducidad de la sesión de pago si el API la envía (pay-session). */
  expiresAt?: string | null;
  onClose: () => void;
  onPaid: () => void;
};

type DoneKind = 'paid' | 'expired' | 'cancelled' | 'failed' | null;

function statusFromLocal(local: TransfermovilLocalStatus): string {
  return paymentStatusLabel(local.paymentStatus ?? 'PENDING');
}

export function TransfermovilPayModal({ visible, pay, expiresAt, onClose, onPaid }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [statusLabel, setStatusLabel] = useState(() => t('tm_waiting'));
  const [done, setDone] = useState<DoneKind>(null);
  const [expiresLabel, setExpiresLabel] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pollGen = useRef(0);
  const onPaidRef = useRef(onPaid);
  onPaidRef.current = onPaid;
  const orderNumber = pay?.orderNumber ?? null;

  const payload =
    (typeof pay?.paymentPayload === 'string' ? pay.paymentPayload : null) ||
    pay?.qrCode ||
    '';

  useEffect(() => {
    if (!visible || !pay?.orderNumber) return;
    void persistActiveTmPay(pay).catch(() => undefined);
  }, [visible, pay]);

  useEffect(() => {
    if (!expiresAt) {
      setExpiresLabel(null);
      return;
    }
    setExpiresLabel(formatDateTime(expiresAt));
  }, [expiresAt]);

  const runPoll = useCallback(() => {
    if (!visible || !orderNumber || done) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    const gen = ++pollGen.current;
    setStatusLabel(t('tm_polling'));

    void (async () => {
      try {
        const outcome = await waitTransfermovilPaid(orderNumber, {
          signal: ac.signal,
          intervalMs: 4_000,
          onTick: (local) => {
            if (gen !== pollGen.current) return;
            setStatusLabel(t('tm_status', { status: statusFromLocal(local) }));
          },
        });
        if (gen !== pollGen.current || ac.signal.aborted) return;
        if (outcome.kind === 'paid') {
          setDone('paid');
          setStatusLabel(t('tm_paid'));
          void clearActiveTmPay();
          onPaidRef.current();
          return;
        }
        if (outcome.kind === 'cancelled') {
          setDone('cancelled');
          setStatusLabel(t('tm_cancelled'));
          void clearActiveTmPay();
          return;
        }
        if (outcome.kind === 'failed') {
          setDone('failed');
          setStatusLabel(t('tm_failed'));
          void clearActiveTmPay();
          return;
        }
        setDone('expired');
        setStatusLabel(t('tm_expired'));
        void clearActiveTmPay();
      } catch {
        if (ac.signal.aborted || gen !== pollGen.current) return;
        setStatusLabel(t('error_generic'));
      }
    })();
  }, [visible, orderNumber, done]);

  useEffect(() => {
    runPoll();
    return () => {
      abortRef.current?.abort();
      abortRef.current = null;
    };
  }, [runPoll]);

  // Al volver a foreground: poll inmediato (cancela el sleep del bucle anterior).
  useEffect(() => {
    if (!visible || !orderNumber || done) return;
    const onChange = (state: AppStateStatus) => {
      if (state === 'active') runPoll();
    };
    const sub = AppState.addEventListener('change', onChange);
    return () => sub.remove();
  }, [visible, orderNumber, done, runPoll]);

  const openTm = async () => {
    if (!payload) return;
    await openTransfermovilWithPayload(payload);
  };

  const handleClose = () => {
    abortRef.current?.abort();
    setDone(null);
    setStatusLabel(t('tm_waiting'));
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{t('pay_transfermovil')}</Text>
            <Pressable onPress={handleClose} hitSlop={10} accessibilityLabel={t('common_close')}>
              <Ionicons name="close" size={22} color={colors.foreground} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            {!pay ? (
              <ActivityIndicator color={colors.primary} />
            ) : (
              <>
                <Text style={styles.order}>{t('tm_order', { order: pay.orderNumber })}</Text>
                <Text style={styles.amount}>{formatMoney(Number(pay.amount ?? 0))}</Text>
                {expiresLabel ? (
                  <Text style={styles.expires} testID="tm-expires">
                    {t('tm_expires_at', { date: expiresLabel })}
                  </Text>
                ) : null}

                <View style={styles.qrBox}>
                  {payload ? (
                    <View style={styles.qrCanvas}>
                      <QRCode value={payload} size={220} backgroundColor="#FFFFFF" color={MaytechTextPrimary} />
                    </View>
                  ) : (
                    <Ionicons name="qr-code-outline" size={48} color={colors.primary} />
                  )}
                  <Text style={styles.qrHint}>{t('tm_qr_hint')}</Text>
                  {payload ? (
                    <Text style={styles.payload} selectable numberOfLines={4}>
                      {payload}
                    </Text>
                  ) : (
                    <Text style={styles.payload}>{t('tm_no_payload')}</Text>
                  )}
                </View>

                <Button
                  onPress={() => void openTm()}
                  disabled={!payload || done === 'paid'}
                  testID="tm-open-app"
                >
                  {Platform.OS === 'android' ? t('tm_open_app') : t('tm_open_web')}
                </Button>

                <View style={styles.statusRow}>
                  {done === null ? <ActivityIndicator size="small" color={colors.accent} /> : null}
                  <Text
                    style={[
                      styles.status,
                      done === 'paid' && { color: '#16A34A' },
                      (done === 'expired' || done === 'cancelled' || done === 'failed') && {
                        color: colors.destructive,
                      },
                    ]}
                    testID="tm-status"
                  >
                    {statusLabel}
                  </Text>
                </View>

                <Button variant="outline" onPress={handleClose} testID="tm-close">
                  {done === null ? t('tm_cancel_wait') : t('tm_close')}
                </Button>
              </>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    backgroundColor: colors.card,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontFamily: fonts.bold, fontSize: 16, color: colors.foreground },
  body: { padding: spacing.lg, gap: 14, paddingBottom: spacing['3xl'] },
  order: { fontFamily: fonts.medium, fontSize: 14, color: colors.mutedForeground },
  amount: { fontFamily: fonts.bold, fontSize: 28, color: colors.primary },
  expires: { fontFamily: fonts.medium, fontSize: 12, color: colors.warning },
  qrBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 8,
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  qrCanvas: {
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
  },
  qrHint: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
  payload: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.foreground,
    textAlign: 'center',
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  status: { fontFamily: fonts.medium, fontSize: 13, color: colors.foreground },
});
}
