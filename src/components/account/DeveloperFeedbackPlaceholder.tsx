import { useTheme } from '../../theme/ThemeProvider';
/**
 * Placeholder «Comentarios al desarrollador» (C18 / P2.3).
 * Sin API: copy + CTA deshabilitado («próximamente»). Futuro: formulario/correo.
 */

import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { t } from '../../i18n';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';

/** Contrato C18: sin envío real; CTA siempre deshabilitado. */
export const DEV_FEEDBACK_PLACEHOLDER = {
  ctaDisabled: true as const,
  hasApi: false as const,
};

type Props = {
  /** Icono decorativo centrado (pantalla hija). */
  showIcon?: boolean;
  testID?: string;
};

export function DeveloperFeedbackPlaceholder({
  showIcon = false,
  testID = 'dev-feedback-placeholder',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return (
    <View style={styles.card} testID={testID}>
      {showIcon ? (
        <View style={styles.iconWrap} accessibilityElementsHidden>
          <Ionicons name="chatbubble-ellipses-outline" size={28} color={colors.accent} />
        </View>
      ) : null}
      <Text style={styles.title}>{t('dev_feedback_title')}</Text>
      <Text style={styles.body} testID="dev-feedback-copy">
        {t('dev_feedback_body')}
      </Text>
      <Text style={styles.soon}>{t('dev_feedback_soon')}</Text>
      <Button
        variant="secondary"
        disabled={DEV_FEEDBACK_PLACEHOLDER.ctaDisabled}
        testID="dev-feedback-cta"
        accessibilityLabel={t('dev_feedback_cta')}
      >
        {t('dev_feedback_cta')}
      </Button>
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: 10,
  },
  iconWrap: {
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: radius.md,
    backgroundColor: colors.muted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  title: {
    fontFamily: fonts.semibold,
    fontSize: 15,
    color: colors.foreground,
    textAlign: 'center',
  },
  body: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.foreground,
    lineHeight: 20,
    textAlign: 'center',
  },
  soon: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.mutedForeground,
    textAlign: 'center',
  },
});
}
