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
  /** Ancho del SVG renderizado (default 160). */
  width?: number;
  /** Alto del SVG renderizado (default 54). */
  height?: number;
  /**
   * `row`: SVG + botón refresh en línea (pantallas/forms).
   * `stack`: SVG a ancho completo y refresh debajo (modales con captcha grande).
   */
  layout?: 'row' | 'stack';
};

const DEFAULT_W = 160;
const DEFAULT_H = 54;

/** Renderiza el SVG del captcha del backend (04 §5.8). */
export function SvgCaptchaBox({
  svg,
  loading,
  onRefresh,
  width = DEFAULT_W,
  height = DEFAULT_H,
  layout = 'row',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(
    () => createStyles(colors, width, height, layout),
    [colors, width, height, layout],
  );
  return (
    <View style={styles.row}>
      <View style={styles.svgBox}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : svg ? (
          <SvgXml xml={svg} width={width} height={height} preserveAspectRatio="xMidYMid meet" />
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

function createStyles(
  colors: ColorTokens,
  svgW: number,
  svgH: number,
  layout: 'row' | 'stack',
) {
  const stacked = layout === 'stack';
  return StyleSheet.create({
    row: {
      flexDirection: stacked ? 'column' : 'row',
      alignItems: stacked ? 'stretch' : 'center',
      gap: stacked ? 8 : 12,
    },
    svgBox: {
      width: stacked ? '100%' : svgW + 8,
      height: svgH + 8,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      alignSelf: stacked ? 'stretch' : undefined,
    },
    placeholder: {
      fontFamily: fonts.regular,
      color: colors.mutedForeground,
      fontSize: 12,
    },
    refreshBtn: {
      paddingHorizontal: 12,
      paddingVertical: stacked ? 8 : 10,
      borderRadius: radius.md,
      backgroundColor: colors.secondary,
      alignSelf: stacked ? 'flex-end' : undefined,
    },
    refreshText: {
      fontFamily: fonts.semibold,
      fontSize: 13,
      color: colors.foreground,
    },
  });
}
