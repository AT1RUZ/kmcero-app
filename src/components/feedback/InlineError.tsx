/**
 * Banner de error inline (C16) — mensaje + reintento opcional.
 */

import React from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { t, userErrorMessage, type I18nKey } from '../../i18n';
import { radius } from '../../theme/colors';
import { useTheme } from '../../theme/ThemeProvider';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';

type Props = {
  /** Texto ya resuelto, o `error` + `fallbackKey` vía `userErrorMessage`. */
  message?: string;
  error?: unknown;
  fallbackKey?: I18nKey;
  onRetry?: () => void;
  retryLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
};

export function InlineError({
  message,
  error,
  fallbackKey = 'error_generic',
  onRetry,
  retryLabel,
  testID = 'inline-error',
  style,
}: Props) {
  const { colors } = useTheme();
  const text =
    (message && message.trim()) ||
    (error !== undefined ? userErrorMessage(error, fallbackKey) : t(fallbackKey));

  return (
    <View
      style={[
        styles.box,
        {
          borderColor: colors.destructive,
          backgroundColor: colors.secondary,
        },
        style,
      ]}
      testID={testID}
      accessibilityRole="alert"
      accessibilityLabel={text}
    >
      <Text style={[styles.text, { color: colors.foreground }]}>{text}</Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          style={({ pressed }) => [styles.retry, pressed && styles.retryPressed]}
          testID={`${testID}-retry`}
          accessibilityRole="button"
          accessibilityLabel={retryLabel ?? t('common_retry')}
        >
          <Text style={[styles.retryText, { color: colors.accent }]}>
            {retryLabel ?? t('common_retry')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  text: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
  },
  retry: {
    alignSelf: 'flex-start',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  retryPressed: { opacity: 0.7 },
  retryText: {
    fontFamily: fonts.medium,
    fontSize: 13,
  },
});
