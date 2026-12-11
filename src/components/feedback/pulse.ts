/**
 * Opacidad pulse compartida para skeletons (estilo web).
 */

import { useEffect, useRef } from 'react';
import { Animated } from 'react-native';

export function usePulseOpacity(min = 0.4, max = 1, durationMs = 700): Animated.Value {
  const opacity = useRef(new Animated.Value(min + 0.05)).current;

  useEffect(() => {
    const anim = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: max,
          duration: durationMs,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: min,
          duration: durationMs,
          useNativeDriver: true,
        }),
      ]),
    );
    anim.start();
    return () => anim.stop();
  }, [opacity, min, max, durationMs]);

  return opacity;
}
