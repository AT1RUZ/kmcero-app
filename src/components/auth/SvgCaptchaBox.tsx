import React, { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { t } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';

type Props = {
  svg: string | null;
  loading: boolean;
  onRefresh: () => void;
};

/** Renderiza el SVG del captcha del backend (04 §5.8). */
export function SvgCaptchaBox({ svg, loading, onRefresh }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.row}>
      <View style={styles.svgBox}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : svg ? (
          <SvgXml xml={svg} width={160} height={54} preserveAspectRatio="xMidYMid meet" />
        ) : (
          <Text style={styles.placeholder}>{t('captcha_missing')}</Text>
        )}
      </View>
      <Pressable
        onPress={onRefresh}
        disabled={loading}
        style={({ pressed }) => [styles.refreshBtn, pressed && { opacity: 0.85 }]}
      >
        <Text style={styles.refreshText}>{t('captcha_refresh')}</Text>
      </Pressable>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  svgBox: {
    width: 168,
    height: 58,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  placeholder: {
    fontFamily: fonts.regular,
    color: colors.mutedForeground,
    fontSize: 12,
  },
  refreshBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.secondary,
  },
  refreshText: {
    fontFamily: fonts.semibold,
    fontSize: 13,
    color: colors.foreground,
  },
});
}
