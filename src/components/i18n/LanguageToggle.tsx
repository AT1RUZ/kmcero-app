import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { t, type LocaleCode } from '../../i18n';
import { useLocale } from '../../i18n/LocaleProvider';
import { radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { useTheme } from '../../theme/ThemeProvider';

type Props = {
  testID?: string;
};

const OPTIONS: { value: LocaleCode; labelKey: 'language_es' | 'language_en' }[] = [
  { value: 'es', labelKey: 'language_es' },
  { value: 'en', labelKey: 'language_en' },
];

/** Selector binario Español / English (Settings). */
export function LanguageToggle({ testID = 'language-toggle' }: Props) {
  const { locale, setLocale } = useLocale();
  const { colors, isDark } = useTheme();

  const idleColor = colors.mutedForeground;
  const activeColor = colors.accent;
  const activeBg = isDark ? colors.accent + '38' : colors.accent + '24';

  return (
    <View
      style={[styles.row, { backgroundColor: colors.muted }]}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('language_select')}
      testID={testID}
    >
      {OPTIONS.map((opt) => {
        const selected = locale === opt.value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => setLocale(opt.value)}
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
            <Text
              style={[
                styles.label,
                { color: selected ? activeColor : idleColor },
              ]}
            >
              {t(opt.labelKey)}
            </Text>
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
    minWidth: 72,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
});
