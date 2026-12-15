/**
 * Fase F: navbar flotante que se oculta al bajar y reaparece al subir.
 *
 * - `Animated.Value` compartido (translateY 0 → altura de la pill + inset).
 * - Umbral de 12 px para no reaccionar a micro-scrolls.
 * - Respeta "reducir movimiento": salta sin animación.
 * - Al cambiar de tab se vuelve a 0 (siempre visible).
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import {
  AccessibilityInfo,
  Animated,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BOTTOM_PILL_HEIGHT,
  BOTTOM_PILL_MIN_INSET,
} from '../theme/colors';

const HIDE_THRESHOLD = 12;
const ANIMATION_MS = 200;

type TabBarVisibility = {
  /** Desplazamiento vertical actual de la pill (0 visible, positivo oculta). */
  translateY: Animated.Value;
  /** Oculta (true) o muestra (false) con animación. */
  setHidden: (hidden: boolean) => void;
  /** Vuelve a mostrar de inmediato al cambiar de tab. */
  reset: () => void;
};

const NOOP: TabBarVisibility = {
  translateY: new Animated.Value(0),
  setHidden: () => undefined,
  reset: () => undefined,
};

const TabBarVisibilityContext = createContext<TabBarVisibility | null>(null);

export function TabBarVisibilityProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const translateY = useRef(new Animated.Value(0)).current;
  const hiddenRef = useRef(false);
  const reduceMotionRef = useRef(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) reduceMotionRef.current = enabled;
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reduceMotionRef.current = enabled;
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  const offset = BOTTOM_PILL_HEIGHT + Math.max(insets.bottom, BOTTOM_PILL_MIN_INSET);

  const setHidden = useCallback(
    (hidden: boolean) => {
      if (hiddenRef.current === hidden) return;
      hiddenRef.current = hidden;
      if (reduceMotionRef.current) {
        translateY.setValue(hidden ? offset : 0);
        return;
      }
      Animated.timing(translateY, {
        toValue: hidden ? offset : 0,
        duration: ANIMATION_MS,
        useNativeDriver: true,
      }).start();
    },
    [offset, translateY],
  );

  const reset = useCallback(() => {
    hiddenRef.current = false;
    translateY.setValue(0);
  }, [translateY]);

  const value = useMemo(
    () => ({ translateY, setHidden, reset }),
    [translateY, setHidden, reset],
  );

  return (
    <TabBarVisibilityContext.Provider value={value}>
      {children}
    </TabBarVisibilityContext.Provider>
  );
}

export function useTabBarVisibility(): TabBarVisibility {
  return useContext(TabBarVisibilityContext) ?? NOOP;
}

/**
 * Hook para las pantallas con scroll: devuelve `onScroll` + `scrollEventThrottle`.
 * Compón con otros handlers si la pantalla ya usa `onScroll` (llama a ambos).
 */
export function useHideOnScroll(): {
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollEventThrottle: number;
} {
  const { setHidden } = useTabBarVisibility();
  const lastY = useRef(0);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const y = event.nativeEvent.contentOffset.y;
      if (y <= HIDE_THRESHOLD) {
        setHidden(false);
        lastY.current = Math.max(0, y);
        return;
      }
      const delta = y - lastY.current;
      if (Math.abs(delta) < HIDE_THRESHOLD) return;
      setHidden(delta > 0);
      lastY.current = y;
    },
    [setHidden],
  );

  return { onScroll, scrollEventThrottle: 16 };
}
