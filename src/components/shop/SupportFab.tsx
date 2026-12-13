import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Linking,
  PanResponder,
  StyleProp,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { t } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { getTelegramSupportUrl } from '../../lib/support/contactSupport';
import { logError } from '../../telemetry/logger';
import { BOTTOM_PILL_HEIGHT, BOTTOM_PILL_MIN_INSET } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing } from '../../theme/spacing';
import { fonts } from '../../theme/typography';

/**
 * Chip de ayuda / soporte (Telegram) — pastilla con icono + etiqueta en 2 líneas.
 * Arrastrable; el toque sin arrastre abre Telegram.
 *
 * Al soltar el arrastre, X se anima al borde izquierdo o derecho más cercano (Y libre).
 * Posición persistida en AsyncStorage (`@kmcero/support-fab-position`).
 */
export type SupportFabProps = {
  /** Sobrescribe offset inferior/derecho por defecto al calcular la posición inicial. */
  style?: StyleProp<ViewStyle>;
};

const FAB_HEIGHT = 52;
/** Ancho fijo para bounds/drag; cabe icono + “Ayuda/Soporte” o “Help/Support”. */
const FAB_WIDTH = 112;
/** Halo pegado al borde (no blob grande). */
const GLOW_PAD = 4;
/** Pulso suave del glow: 1 ↔ 1.05 (amplitud pequeña). */
const GLOW_PULSE_MIN = 1;
const GLOW_PULSE_MAX = 1.05;
const ICON_SIZE = 22;
/** Distancia mínima (px) para tratar el gesto como arrastre y no como tap. */
const DRAG_THRESHOLD_PX = 8;
const STORAGE_KEY = '@kmcero/support-fab-position';

/** Logo Telegram (círculo + avión) — viewBox 24×24. */
const TELEGRAM_PATH =
  'M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z';

type FabPosition = { x: number; y: number };

function clamp(n: number, min: number, max: number) {
  if (max < min) return min;
  return Math.min(max, Math.max(min, n));
}

/** Elige el borde horizontal más cercano (minX = izquierda, maxX = derecha). */
function snapXToNearestEdge(x: number, minX: number, maxX: number) {
  const mid = (minX + maxX) / 2;
  return x < mid ? minX : maxX;
}

function parseStoredPosition(raw: string | null): FabPosition | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<FabPosition>;
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore corrupt storage
  }
  return null;
}

export function SupportFab({ style }: SupportFabProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [pressed, setPressed] = useState(false);

  const flatStyle = StyleSheet.flatten(style) ?? {};
  const edgeRight = typeof flatStyle.right === 'number' ? flatStyle.right : spacing.lg;
  // Default: FAB bottom alinea con el top del BottomPill (sin el +16 de CONTENT_GAP).
  const edgeBottom =
    typeof flatStyle.bottom === 'number'
      ? flatStyle.bottom
      : Math.max(insets.bottom, BOTTOM_PILL_MIN_INSET) + BOTTOM_PILL_HEIGHT;
  const edgeLeft = spacing.lg;
  const edgeTop = insets.top + spacing.sm;

  const bounds = useMemo(() => {
    const minX = edgeLeft;
    const maxX = Math.max(minX, windowWidth - FAB_WIDTH - edgeRight);
    const minY = edgeTop;
    const maxY = Math.max(minY, windowHeight - FAB_HEIGHT - edgeBottom);
    return { minX, maxX, minY, maxY };
  }, [edgeBottom, edgeLeft, edgeRight, edgeTop, windowHeight, windowWidth]);

  const defaultPos = useMemo(
    (): FabPosition => ({ x: bounds.maxX, y: bounds.maxY }),
    [bounds.maxX, bounds.maxY],
  );

  const pan = useRef(new Animated.ValueXY(defaultPos)).current;
  const glowPulse = useRef(new Animated.Value(GLOW_PULSE_MIN)).current;
  const originRef = useRef<FabPosition>(defaultPos);
  const movedRef = useRef(false);
  const boundsRef = useRef(bounds);
  boundsRef.current = bounds;

  const openTelegram = useCallback(() => {
    const url = getTelegramSupportUrl();
    void Linking.openURL(url).catch((err) => {
      logError(err, 'supportFab.telegram');
      showMessageToast(t('contacts_open_failed'), 'error');
    });
  }, []);

  const applyPosition = useCallback(
    (pos: FabPosition, persist: boolean) => {
      const b = boundsRef.current;
      const clampedX = clamp(pos.x, b.minX, b.maxX);
      const next = {
        x: snapXToNearestEdge(clampedX, b.minX, b.maxX),
        y: clamp(pos.y, b.minY, b.maxY),
      };
      originRef.current = next;
      pan.setValue(next);
      if (persist) {
        void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
      }
    },
    [pan],
  );

  const snapAndPersist = useCallback(
    (pos: FabPosition) => {
      const b = boundsRef.current;
      const next = {
        x: snapXToNearestEdge(clamp(pos.x, b.minX, b.maxX), b.minX, b.maxX),
        y: clamp(pos.y, b.minY, b.maxY),
      };
      Animated.spring(pan, {
        toValue: next,
        useNativeDriver: false,
        friction: 7,
        tension: 90,
      }).start(({ finished }) => {
        if (!finished) return;
        originRef.current = next;
        void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
      });
    },
    [pan],
  );

  // Carga posición guardada y reclampa si cambia el viewport / offsets.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = parseStoredPosition(await AsyncStorage.getItem(STORAGE_KEY).catch(() => null));
      if (cancelled) return;
      applyPosition(stored ?? defaultPos, false);
    })();
    return () => {
      cancelled = true;
    };
  }, [applyPosition, defaultPos]);

  // Pulso suave del halo (amplitud pequeña, pegado al borde).
  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(glowPulse, {
          toValue: GLOW_PULSE_MAX,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(glowPulse, {
          toValue: GLOW_PULSE_MIN,
          duration: 1400,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => {
      anim.stop();
    };
  }, [glowPulse]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          pan.stopAnimation((value) => {
            const b = boundsRef.current;
            const current = {
              x: clamp(value.x, b.minX, b.maxX),
              y: clamp(value.y, b.minY, b.maxY),
            };
            originRef.current = current;
            pan.setValue(current);
          });
          movedRef.current = false;
          setPressed(true);
        },
        onPanResponderMove: (_evt, gesture) => {
          if (
            Math.abs(gesture.dx) > DRAG_THRESHOLD_PX ||
            Math.abs(gesture.dy) > DRAG_THRESHOLD_PX
          ) {
            movedRef.current = true;
          }
          const b = boundsRef.current;
          pan.setValue({
            x: clamp(originRef.current.x + gesture.dx, b.minX, b.maxX),
            y: clamp(originRef.current.y + gesture.dy, b.minY, b.maxY),
          });
        },
        onPanResponderRelease: (_evt, gesture) => {
          setPressed(false);
          const b = boundsRef.current;
          const next = {
            x: clamp(originRef.current.x + gesture.dx, b.minX, b.maxX),
            y: clamp(originRef.current.y + gesture.dy, b.minY, b.maxY),
          };
          if (!movedRef.current) {
            originRef.current = next;
            pan.setValue(next);
            openTelegram();
            return;
          }
          snapAndPersist(next);
        },
        onPanResponderTerminate: () => {
          setPressed(false);
          applyPosition(originRef.current, false);
        },
      }),
    [applyPosition, openTelegram, pan, snapAndPersist],
  );

  const helpLabel = t('support_fab_label_help');
  const supportLabel = t('support_fab_label_support');

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.wrap,
        {
          transform: [{ scale: pressed ? 0.96 : 1 }],
          opacity: pressed ? 0.88 : 1,
        },
        pan.getLayout(),
      ]}
      accessible
      accessibilityRole="button"
      accessibilityLabel={t('support_fab_a11y')}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate') {
          openTelegram();
        }
      }}
      testID="support-fab"
    >
      {/* Halo corto + pulso suave (1 ↔ 1.05). */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glow,
          {
            backgroundColor: colors.accent + '33',
            shadowColor: colors.accent,
            transform: [{ scale: glowPulse }],
          },
        ]}
      />
      <View
        style={[
          styles.fab,
          {
            backgroundColor: colors.accent + '55',
            borderColor: colors.accent,
            shadowColor: colors.accent,
          },
        ]}
      >
        <Svg width={ICON_SIZE} height={ICON_SIZE} viewBox="0 0 24 24" accessibilityElementsHidden>
          <Path d={TELEGRAM_PATH} fill={colors.black} />
        </Svg>
        <View style={styles.labelCol}>
          <Text style={[styles.label, { color: colors.black }]} numberOfLines={1}>
            {helpLabel}
          </Text>
          <Text style={[styles.label, { color: colors.black }]} numberOfLines={1}>
            {supportLabel}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    width: FAB_WIDTH,
    height: FAB_HEIGHT,
    zIndex: 20,
  },
  glow: {
    position: 'absolute',
    width: FAB_WIDTH + GLOW_PAD * 2,
    height: FAB_HEIGHT + GLOW_PAD * 2,
    borderRadius: (FAB_HEIGHT + GLOW_PAD * 2) / 2,
    left: -GLOW_PAD,
    top: -GLOW_PAD,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.55,
    shadowRadius: 6,
    elevation: 4,
  },
  fab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 12,
    borderRadius: FAB_HEIGHT / 2,
    borderWidth: 2,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.45,
    shadowRadius: 5,
    elevation: 4,
  },
  labelCol: {
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  label: {
    fontFamily: fonts.semibold,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.1,
    lineHeight: 15,
  },
});
