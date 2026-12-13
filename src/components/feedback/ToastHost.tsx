/**
 * Host de toasts (C16). Montar una vez cerca de la raíz (p. ej. AppNavigator).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  dismissToast,
  subscribeToasts,
  type ToastItem,
  type ToastTone,
} from '../../lib/feedback/toastStore';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const [items, setItems] = useState<ToastItem[]>([]);

  // `info` usa accent (naranja): `primary` coincidía con el chrome de auth y el toast
  // quedaba invisible sobre Recuperar / Login / Registro.
  const toneBg = useMemo<Record<ToastTone, string>>(
    () => ({
      error: colors.destructive,
      info: colors.accent,
      success: colors.success,
    }),
    [colors],
  );
  const toneFg = useMemo<Record<ToastTone, string>>(
    () => ({
      error: colors.destructiveForeground,
      info: colors.accentForeground,
      success: colors.primaryForeground,
    }),
    [colors],
  );

  useEffect(() => subscribeToasts(setItems), []);

  useEffect(() => {
    if (items.length === 0) return;
    const timers = items.map((item) =>
      setTimeout(() => dismissToast(item.id), item.durationMs),
    );
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [items]);

  if (items.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.host, { bottom: Math.max(insets.bottom, 12) + 8 }]}
      testID="toast-host"
    >
      {items.map((item) => (
        <Pressable
          key={item.id}
          onPress={() => dismissToast(item.id)}
          style={[styles.toast, { backgroundColor: toneBg[item.tone] }]}
          testID={`toast-${item.tone}`}
          accessibilityRole="alert"
          accessibilityLabel={item.message}
        >
          <Text style={[styles.text, { color: toneFg[item.tone] }]}>{item.message}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    zIndex: 2000,
    elevation: 12,
    gap: spacing.sm,
  },
  toast: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    elevation: 6,
  },
  text: {
    fontFamily: fonts.medium,
    fontSize: 13,
    lineHeight: 18,
  },
});
