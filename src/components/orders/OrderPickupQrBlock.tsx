/**
 * Bloque QR de recogida: variantes hero (legacy), compact (card lista) y minimal (detalle).
 * Payload del QR = `orderNumber` (paridad web). El PIN, si existe, se muestra aparte.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { showMessageToast } from '../../lib/feedback';
import {
  qrSvgToBase64Png,
  savePickupQrImageToGallery,
  sharePickupQrImage,
  type OrderPickupPinEntry,
  type QrSvgRef,
} from '../../lib/orders/shareOrder';
import { formatDateTime, t } from '../../i18n';
import { diag, logError } from '../../telemetry/logger';
import { MaytechTextPrimary, radius, type ColorTokens } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

const QR_SIZE_HERO = 240;
/** Lista: mínimo usable en mostrador (pedido: ≥140). */
const QR_SIZE_COMPACT = 168;
const QR_SIZE_MINIMAL = 120;
const QR_ENLARGE_MAX = 320;
const QR_CANVAS_PAD_COMPACT = 10;

/** En lista Android el SVG de FlatList a menudo no pinta; usamos PNG vía toDataURL. */
const USE_BITMAP_QR_IN_LIST = Platform.OS === 'android';

export type OrderPickupQrVariant = 'hero' | 'compact' | 'minimal';

export type OrderPickupQrBlockProps = {
  /** Texto plano del QR = `orderNumber` (no el PIN). */
  qrValue: string;
  /** PINs de ítems PICKUP, si el backend los generó (UI aparte). */
  pins?: OrderPickupPinEntry[];
  orderNumber?: string | null;
  /** `compact` = card lista (foto); `minimal` = detalle quieto; `hero` = bloque completo. */
  variant?: OrderPickupQrVariant;
  testID?: string;
};

export function OrderPickupQrBlock({
  qrValue: rawQrValue,
  pins = [],
  orderNumber,
  variant = 'hero',
  testID,
}: OrderPickupQrBlockProps) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { width: windowWidth } = useWindowDimensions();
  const svgRef = useRef<QrSvgRef | null>(null);
  const [enlarged, setEnlarged] = useState(false);
  const [busy, setBusy] = useState<'share' | 'download' | null>(null);
  const [bitmapUri, setBitmapUri] = useState<string | null>(null);

  const qrValue = rawQrValue.trim();
  const displayOrder = (orderNumber?.trim() || qrValue);
  const enlargeSize = Math.min(QR_ENLARGE_MAX, Math.max(220, windowWidth - spacing.lg * 4));
  const qrSize =
    variant === 'compact'
      ? Math.max(140, QR_SIZE_COMPACT)
      : variant === 'minimal'
        ? QR_SIZE_MINIMAL
        : QR_SIZE_HERO;
  const preferBitmap = variant === 'compact' && USE_BITMAP_QR_IN_LIST;

  const captureBase64 = useCallback(async () => {
    if (bitmapUri?.startsWith('data:image')) {
      const comma = bitmapUri.indexOf(',');
      return comma >= 0 ? bitmapUri.slice(comma + 1) : bitmapUri;
    }
    return qrSvgToBase64Png(svgRef.current);
  }, [bitmapUri]);

  useEffect(() => {
    if (!preferBitmap || !qrValue) {
      setBitmapUri(null);
      return;
    }
    let cancelled = false;
    const tryCapture = () => {
      const ref = svgRef.current;
      if (!ref?.toDataURL) return false;
      try {
        ref.toDataURL((data) => {
          if (cancelled) return;
          const raw = typeof data === 'string' ? data.trim() : '';
          if (!raw) return;
          const uri = raw.startsWith('data:') ? raw : `data:image/png;base64,${raw}`;
          setBitmapUri(uri);
          diag('orders', 'OrderPickupQrBlock.bitmapOk', { qrLen: qrValue.length });
        });
        return true;
      } catch (err) {
        logError(err, 'orderPickupQr.bitmap');
        return false;
      }
    };
    // El ref del SVG a veces llega un frame después del mount.
    const t0 = setTimeout(() => {
      if (!tryCapture()) {
        setTimeout(() => {
          void tryCapture();
        }, 120);
      }
    }, 32);
    return () => {
      cancelled = true;
      clearTimeout(t0);
    };
  }, [preferBitmap, qrValue, qrSize]);

  const onShare = useCallback(async () => {
    if (busy || !qrValue) return;
    setBusy('share');
    try {
      const base64Png = await captureBase64();
      const result = await sharePickupQrImage({
        base64Png,
        orderNumber: displayOrder,
      });
      if (!result.ok) {
        showMessageToast(result.message || t('order_qr_share_failed'), 'error');
      }
    } catch (err) {
      logError(err, 'orderPickupQr.share');
      showMessageToast(t('order_qr_share_failed'), 'error');
    } finally {
      setBusy(null);
    }
  }, [busy, captureBase64, displayOrder, qrValue]);

  const onDownload = useCallback(async () => {
    if (busy || !qrValue) return;
    setBusy('download');
    try {
      const base64Png = await captureBase64();
      const result = await savePickupQrImageToGallery({
        base64Png,
        orderNumber: displayOrder,
      });
      if (result.ok) {
        showMessageToast(t('order_qr_download_ok'), 'success');
      } else if (result.reason === 'permission_denied') {
        showMessageToast(t('order_qr_download_permission'), 'error');
      } else {
        showMessageToast(result.message || t('order_qr_download_failed'), 'error');
      }
    } catch (err) {
      logError(err, 'orderPickupQr.download');
      showMessageToast(t('order_qr_download_failed'), 'error');
    } finally {
      setBusy(null);
    }
  }, [busy, captureBase64, displayOrder, qrValue]);

  if (!qrValue) return null;

  const pinsBlock =
    pins.length > 0 ? (
      <View style={styles.pinsBlock}>
        {pins.map((p) => {
          const expiryText = p.label?.trim()
            ? p.label.trim()
            : p.expiresAt
              ? t('order_pin_expires', { date: formatDateTime(p.expiresAt) })
              : null;
          return (
            <View key={p.pin} style={styles.pinRow}>
              <Text style={styles.pin} selectable testID={`order-pin-${p.pin}`}>
                {t('order_pickup_pin', { pin: p.pin })}
              </Text>
              {expiryText ? <Text style={styles.muted}>{expiryText}</Text> : null}
            </View>
          );
        })}
      </View>
    ) : null;

  const enlargeModal = (
    <Modal
      visible={enlarged}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={() => setEnlarged(false)}
    >
      <SafeAreaView style={styles.enlargeSafe} edges={['top', 'bottom']}>
        <View style={styles.enlargeHeader}>
          <Text style={styles.enlargeTitle}>{t('order_qr_title')}</Text>
          <Pressable
            onPress={() => setEnlarged(false)}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t('order_qr_enlarge_done')}
            testID={`order-qr-enlarge-done-${qrValue}`}
          >
            <Text style={styles.done}>{t('order_qr_enlarge_done')}</Text>
          </Pressable>
        </View>
        <View style={styles.enlargeBody}>
          <Text style={styles.enlargeOrder} selectable>
            {t('order_number', { order: displayOrder })}
          </Text>
          <View style={styles.enlargeCanvas}>
            <QRCode
              value={qrValue}
              size={enlargeSize}
              backgroundColor="#FFFFFF"
              color={MaytechTextPrimary}
            />
          </View>
          <Text style={styles.caption}>{t('order_qr_order_caption', { order: displayOrder })}</Text>
          {pinsBlock}
        </View>
      </SafeAreaView>
    </Modal>
  );

  const qrPlaceholder = (
    <View
      style={[styles.qrPlaceholder, { width: qrSize, height: qrSize }]}
      accessibilityLabel={t('order_qr_title')}
      testID={`order-qr-placeholder-${qrValue}`}
    >
      <Text style={styles.qrPlaceholderText}>{t('order_qr_placeholder')}</Text>
    </View>
  );

  const qrCanvas = (
    <View
      style={[
        styles.qrCanvas,
        variant !== 'hero' && styles.qrCanvasCompact,
        variant === 'compact' && {
          width: qrSize + QR_CANVAS_PAD_COMPACT * 2,
          height: qrSize + QR_CANVAS_PAD_COMPACT * 2,
        },
      ]}
      collapsable={false}
      testID={`order-qr-${qrValue}`}
    >
      {preferBitmap ? (
        bitmapUri ? (
          <Image
            source={{ uri: bitmapUri }}
            style={{ width: qrSize, height: qrSize }}
            resizeMode="contain"
            accessibilityLabel={t('order_qr_title')}
          />
        ) : (
          qrPlaceholder
        )
      ) : (
        <QRCode
          value={qrValue}
          size={qrSize}
          backgroundColor="#FFFFFF"
          color={MaytechTextPrimary}
          getRef={(c) => {
            svgRef.current = c;
          }}
        />
      )}
      {/* Generador off-tree: mantiene ref SVG para toDataURL aunque mostremos Image/placeholder. */}
      {preferBitmap ? (
        <View style={styles.hiddenQr} pointerEvents="none" collapsable={false}>
          <QRCode
            value={qrValue}
            size={qrSize}
            backgroundColor="#FFFFFF"
            color={MaytechTextPrimary}
            getRef={(c) => {
              svgRef.current = c;
            }}
          />
        </View>
      ) : null}
    </View>
  );

  const actionsCompact = (
    <View style={styles.compactActions}>
      <ToolbarAction
        icon="expand-outline"
        label={t('order_qr_enlarge_action')}
        onPress={() => setEnlarged(true)}
        disabled={busy !== null}
        testID={`order-qr-enlarge-${qrValue}`}
      />
      <ToolbarAction
        icon="download-outline"
        label={t('order_qr_download_action')}
        onPress={() => void onDownload()}
        loading={busy === 'download'}
        disabled={busy !== null}
        testID={`order-qr-download-${qrValue}`}
      />
      <ToolbarAction
        icon="share-social-outline"
        label={t('order_qr_share_action')}
        onPress={() => void onShare()}
        loading={busy === 'share'}
        disabled={busy !== null}
        testID={`order-qr-share-${qrValue}`}
      />
    </View>
  );

  if (variant === 'compact') {
    return (
      <View style={styles.compactBox} testID={testID ?? 'order-list-qr-block'}>
        <Text style={styles.compactLabel}>{t('orders_card_qr_dispatcher')}</Text>
        <Text style={styles.compactOrder} selectable testID={`order-list-qr-order-${qrValue}`}>
          {t('order_number', { order: displayOrder })}
        </Text>
        {qrCanvas}
        <Text style={styles.caption} selectable>
          {t('order_qr_order_caption', { order: displayOrder })}
        </Text>
        {pinsBlock}
        {actionsCompact}
        {enlargeModal}
      </View>
    );
  }

  if (variant === 'minimal') {
    return (
      <View style={styles.minimalBox} testID={testID ?? `order-pickup-qr-${qrValue}`}>
        <Text style={styles.orderLine} selectable>
          {t('order_number', { order: displayOrder })}
        </Text>
        {qrCanvas}
        <Text style={styles.caption}>{t('order_qr_order_caption', { order: displayOrder })}</Text>
        {pinsBlock}
        <View style={styles.iconRow}>
          <IconAction
            icon="expand-outline"
            label={t('order_qr_enlarge_action')}
            onPress={() => setEnlarged(true)}
            disabled={busy !== null}
            testID={`order-qr-enlarge-${qrValue}`}
          />
          <IconAction
            icon="download-outline"
            label={t('order_qr_download_action')}
            onPress={() => void onDownload()}
            loading={busy === 'download'}
            disabled={busy !== null}
            testID={`order-qr-download-${qrValue}`}
          />
          <IconAction
            icon="share-social-outline"
            label={t('order_qr_share_action')}
            onPress={() => void onShare()}
            loading={busy === 'share'}
            disabled={busy !== null}
            testID={`order-qr-share-${qrValue}`}
          />
        </View>
        {enlargeModal}
      </View>
    );
  }

  return (
    <View style={styles.hero} testID={testID ?? `order-pickup-qr-${qrValue}`}>
      <Text style={styles.heroTitle}>{t('order_qr_title')}</Text>
      <Text style={styles.orderLine} selectable>
        {t('order_number', { order: displayOrder })}
      </Text>
      <Text style={styles.muted}>{t('order_pin_qr_hint')}</Text>

      {qrCanvas}
      <Text style={styles.caption}>{t('order_qr_order_caption', { order: displayOrder })}</Text>
      {pinsBlock}

      <View style={styles.toolbar}>
        <ToolbarAction
          icon="share-outline"
          label={t('order_qr_share_action')}
          onPress={() => void onShare()}
          loading={busy === 'share'}
          disabled={busy !== null}
          testID={`order-qr-share-${qrValue}`}
        />
        <ToolbarAction
          icon="expand-outline"
          label={t('order_qr_enlarge_action')}
          onPress={() => setEnlarged(true)}
          disabled={busy !== null}
          testID={`order-qr-enlarge-${qrValue}`}
        />
        <ToolbarAction
          icon="download-outline"
          label={t('order_qr_download_action')}
          onPress={() => void onDownload()}
          loading={busy === 'download'}
          disabled={busy !== null}
          testID={`order-qr-download-${qrValue}`}
        />
      </View>

      {enlargeModal}
    </View>
  );
}

function IconAction({
  icon,
  label,
  onPress,
  loading,
  disabled,
  testID,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.iconBtn,
        pressed && !disabled && { opacity: 0.75 },
        disabled && { opacity: 0.5 },
      ]}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.foreground} />
      ) : (
        <Ionicons name={icon} size={20} color={colors.foreground} />
      )}
    </Pressable>
  );
}

function ToolbarAction({
  icon,
  label,
  onPress,
  loading,
  disabled,
  testID,
}: {
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.toolBtn,
        pressed && !disabled && { opacity: 0.75 },
        disabled && { opacity: 0.5 },
      ]}
      testID={testID}
    >
      {loading ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <Ionicons name={icon} size={22} color={colors.primary} />
      )}
      <Text style={styles.toolLabel} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    hero: {
      gap: 10,
      padding: spacing.lg,
      borderRadius: radius.xl,
      backgroundColor: colors.card,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      alignItems: 'center',
    },
    heroTitle: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.foreground,
      alignSelf: 'stretch',
      letterSpacing: -0.2,
    },
    compactBox: {
      gap: 12,
      paddingVertical: spacing.md,
      paddingHorizontal: spacing.md,
      borderRadius: radius.lg,
      borderWidth: 1.5,
      // Android: `dashed`/`dotted` a menudo clippea o no pinta hijos (SVG QR invisible).
      borderStyle: Platform.OS === 'ios' ? 'dashed' : 'solid',
      borderColor: colors.border,
      alignItems: 'stretch',
      backgroundColor: colors.secondary,
      alignSelf: 'stretch',
      overflow: 'visible',
    },
    compactLabel: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      textAlign: 'center',
      alignSelf: 'center',
    },
    compactOrder: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.foreground,
      letterSpacing: -0.2,
      textAlign: 'center',
      alignSelf: 'center',
    },
    compactActions: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      gap: 6,
    },
    qrPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#F3F4F6',
      borderWidth: 1,
      borderColor: colors.border,
      borderStyle: Platform.OS === 'ios' ? 'dashed' : 'solid',
    },
    qrPlaceholderText: {
      fontFamily: fonts.bold,
      fontSize: 28,
      letterSpacing: 4,
      color: colors.mutedForeground,
    },
    minimalBox: {
      gap: 8,
      padding: spacing.md,
      borderRadius: radius.lg,
      backgroundColor: colors.secondary,
      alignItems: 'center',
    },
    orderLine: {
      fontFamily: fonts.bold,
      fontSize: 16,
      color: colors.foreground,
      letterSpacing: -0.2,
      textAlign: 'center',
    },
    pinsBlock: {
      gap: 6,
      alignSelf: 'stretch',
      alignItems: 'center',
    },
    pinRow: {
      gap: 2,
      alignItems: 'center',
    },
    pin: {
      fontFamily: fonts.bold,
      fontSize: 18,
      color: colors.emerald,
      letterSpacing: 1.2,
    },
    muted: {
      fontFamily: fonts.regular,
      fontSize: 13,
      color: colors.mutedForeground,
      lineHeight: 18,
      textAlign: 'center',
    },
    qrCanvas: {
      marginTop: 4,
      padding: 14,
      backgroundColor: '#FFFFFF',
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    qrCanvasCompact: {
      padding: QR_CANVAS_PAD_COMPACT,
      alignSelf: 'center',
      overflow: 'visible',
    },
    caption: {
      fontFamily: fonts.medium,
      fontSize: 12,
      color: colors.mutedForeground,
      textAlign: 'center',
      alignSelf: 'center',
    },
    toolbar: {
      flexDirection: 'row',
      alignSelf: 'stretch',
      marginTop: 6,
      gap: 6,
    },
    toolBtn: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      paddingVertical: 10,
      paddingHorizontal: 4,
      borderRadius: radius.md,
      backgroundColor: colors.secondary,
      borderWidth: 1,
      borderColor: colors.border,
      minHeight: 64,
    },
    toolLabel: {
      fontFamily: fonts.medium,
      fontSize: 11,
      color: colors.foreground,
      textAlign: 'center',
    },
    iconRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 10,
      marginTop: 2,
    },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: radius.md,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.secondary,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    enlargeSafe: { flex: 1, backgroundColor: colors.background },
    enlargeHeader: {
      height: 56,
      paddingHorizontal: spacing.md,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.card,
    },
    enlargeTitle: { fontFamily: fonts.bold, fontSize: 17, color: colors.foreground },
    done: { fontFamily: fonts.semibold, fontSize: 16, color: colors.primary },
    enlargeBody: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 16,
      padding: spacing.lg,
    },
    enlargeOrder: {
      fontFamily: fonts.bold,
      fontSize: 20,
      color: colors.foreground,
      letterSpacing: -0.2,
    },
    enlargeCanvas: {
      padding: 16,
      backgroundColor: '#FFFFFF',
      borderRadius: radius.lg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    hiddenQr: {
      position: 'absolute',
      width: 1,
      height: 1,
      opacity: 0,
      overflow: 'hidden',
      left: -4,
      top: -4,
    },
  });
}
