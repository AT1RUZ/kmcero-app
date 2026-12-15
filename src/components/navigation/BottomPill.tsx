import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import { BOTTOM_PILL_HEIGHT, BOTTOM_PILL_MIN_INSET } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import type { BuyerTab } from '../../navigation/types';

/** (64 - 48) / 2 — mismo margen naranja alrededor del indicador */
const PAD = 8;
const INDICATOR_HEIGHT = 48;

const SPRING = {
  friction: 7,
  tension: 68,
  useNativeDriver: false as const,
};

export type BottomPillItem = {
  tab: BuyerTab;
  label: string;
  testID: string;
  /** Icono Ionicons; omitir si `renderIcon` (p. ej. avatar cuenta). */
  icon?: keyof typeof Ionicons.glyphMap;
  renderIcon?: (p: { color: string; size: number; selected: boolean }) => React.ReactNode;
};

type Props = {
  items: BottomPillItem[];
  activeTab: BuyerTab;
  onSelect: (tab: BuyerTab) => void;
  /** Desplazamiento de ocultado (Fase F). Si falta, la pill está siempre visible. */
  translateY?: Animated.Value;
};

/**
 * Pill naranja flotante + indicador deslizante (paridad despachador BottomPill).
 * Sin reanimated: spring con Animated de RN.
 */
export function BottomPill({ items, activeTab, onSelect, translateY }: Props) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const layouts = useRef<{ x: number; w: number }[]>([]);
  const ready = useRef(false);

  const indicatorX = useRef(new Animated.Value(0)).current;
  const indicatorW = useRef(new Animated.Value(0)).current;

  const selectedIndex = (() => {
    const i = items.findIndex((it) => it.tab === activeTab);
    return i >= 0 ? i : 0;
  })();

  function animateTo(index: number, instant = false) {
    const layout = layouts.current[index];
    if (!layout || layout.w <= 0) return;
    if (instant) {
      indicatorX.setValue(layout.x);
      indicatorW.setValue(layout.w);
      return;
    }
    Animated.parallel([
      Animated.spring(indicatorX, { toValue: layout.x, ...SPRING }),
      Animated.spring(indicatorW, { toValue: layout.w, ...SPRING }),
    ]).start();
  }

  useEffect(() => {
    if (!ready.current) return;
    animateTo(selectedIndex, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIndex]);

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrap,
        { paddingBottom: Math.max(insets.bottom, BOTTOM_PILL_MIN_INSET) },
        translateY ? { transform: [{ translateY }] } : null,
      ]}
      testID="buyer-tab-bar"
    >
      <View
        style={[styles.pill, { backgroundColor: colors.accent }]}
        accessibilityRole="tablist"
      >
        <View style={styles.track}>
          <Animated.View
            style={[
              styles.indicator,
              {
                backgroundColor: colors.card,
                transform: [{ translateX: indicatorX }],
                width: indicatorW,
              },
            ]}
          />
          <View style={styles.row}>
            {items.map((item, index) => {
              const selected = selectedIndex === index;
              const iconColor = selected ? colors.foreground : colors.white;
              return (
                <Pressable
                  key={item.tab}
                  onLayout={(e) => {
                    const { x, width } = e.nativeEvent.layout;
                    layouts.current[index] = { x, w: width };
                    if (index === selectedIndex && !ready.current) {
                      animateTo(index, true);
                      ready.current = true;
                    } else if (index === selectedIndex && ready.current) {
                      animateTo(index, false);
                    }
                  }}
                  onPress={() => onSelect(item.tab)}
                  style={styles.item}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  accessibilityLabel={item.label}
                  testID={item.testID}
                >
                  {item.renderIcon ? (
                    item.renderIcon({ color: iconColor, size: 22, selected })
                  ) : (
                    <Ionicons name={item.icon ?? 'ellipse'} size={22} color={iconColor} />
                  )}
                  {selected ? (
                    <Text
                      style={[styles.labelSelected, { color: colors.foreground }]}
                      numberOfLines={1}
                    >
                      {item.label}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    zIndex: 30,
  },
  pill: {
    height: BOTTOM_PILL_HEIGHT,
    borderRadius: BOTTOM_PILL_HEIGHT / 2,
    padding: PAD,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  track: {
    height: INDICATOR_HEIGHT,
    position: 'relative',
    justifyContent: 'center',
  },
  indicator: {
    position: 'absolute',
    top: 0,
    left: 0,
    height: INDICATOR_HEIGHT,
    borderRadius: INDICATOR_HEIGHT / 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: INDICATOR_HEIGHT,
    gap: 4,
  },
  item: {
    height: INDICATOR_HEIGHT,
    borderRadius: INDICATOR_HEIGHT / 2,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  labelSelected: {
    fontFamily: fonts.bold,
    fontSize: 14,
    fontWeight: '700',
  },
});
