import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';

type Props = {
  testID?: string;
};

export function ThemeToggle({ testID = 'theme-toggle' }: Props) {
  const { preference, isDark, cyclePreference, colors } = useTheme();

  const iconName =
    preference === 'system'
      ? 'phone-portrait-outline'
      : preference === 'dark'
        ? 'moon-outline'
        : 'sunny-outline';

  const accessibilityLabel =
    preference === 'system'
      ? 'Tema del sistema'
      : preference === 'dark'
        ? 'Tema oscuro'
        : 'Tema claro';

  return (
    <Pressable
      onPress={cyclePreference}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.85 }]}
      hitSlop={8}
    >
      <Ionicons
        name={iconName}
        size={18}
        color={isDark ? colors.foreground : colors.primaryForeground}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    width: 36,
    height: 36,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
});
