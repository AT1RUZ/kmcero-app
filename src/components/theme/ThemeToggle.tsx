import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import { radius } from '../../theme/colors';
import { useTheme, type ThemePreference } from '../../theme/ThemeProvider';

type Props = {
  testID?: string;
  /**
   * `overlay` — cabecera auth sobre foto oscura (iconos claros en light).
   * `default` — superficies card/settings (iconos muted).
   */
  surface?: 'default' | 'overlay';
};

const OPTIONS: {
  value: ThemePreference;
  icon: keyof typeof Ionicons.glyphMap;
  labelKey: 'theme_system' | 'theme_light' | 'theme_dark';
}[] = [
  { value: 'system', icon: 'phone-portrait-outline', labelKey: 'theme_system' },
  { value: 'light', icon: 'sunny-outline', labelKey: 'theme_light' },
  { value: 'dark', icon: 'moon-outline', labelKey: 'theme_dark' },
];

/** Selector explícito System / Light / Dark (C10). No es toggle binario. */
export function ThemeToggle({ testID = 'theme-toggle', surface = 'default' }: Props) {
  const { preference, isDark, setPreference, colors } = useTheme();

  const idleColor =
    surface === 'overlay' && !isDark ? colors.primaryForeground : colors.mutedForeground;
  const activeColor = colors.accent;
  const activeBg =
    surface === 'overlay'
      ? isDark
        ? 'rgba(254,154,0,0.22)'
        : 'rgba(255,255,255,0.28)'
      : isDark
        ? 'rgba(254,154,0,0.22)'
        : 'rgba(254,154,0,0.14)';
  const rowBg =
    surface === 'overlay'
      ? isDark
        ? 'rgba(255,255,255,0.12)'
        : 'rgba(255,255,255,0.18)'
      : colors.muted;

  return (
    <View
      style={[styles.row, { backgroundColor: rowBg }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('theme_select')}
      testID={testID}
    >
      {OPTIONS.map((opt) => {
        const selected = preference === opt.value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => setPreference(opt.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            accessibilityLabel={t(opt.labelKey)}
            testID={`${testID}-${opt.value}`}
            style={({ pressed }) => [
              styles.btn,
              selected && { backgroundColor: activeBg },
              pressed && { opacity: 0.85 },
            ]}
            hitSlop={4}
          >
            <Ionicons
              name={opt.icon}
              size={16}
              color={selected ? activeColor : idleColor}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    padding: 2,
    borderRadius: radius.md,
  },
  btn: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
