import { useTheme } from '../../theme/ThemeProvider';
/**
 * Acciones de soporte (C6 / C14).
 * Telegram + mailto (email dinámico vía ban-status). Placeholder C18 vive en
 * `DeveloperFeedbackPlaceholder` (pantalla hija del hub; ContactsScreen lo apaga).
 */

import { FontAwesome, Ionicons } from '@expo/vector-icons';
import React, { useMemo } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useSupportContact } from '../../hooks/useSupportContact';
import { t } from '../../i18n';
import { showMessageToast } from '../../lib/feedback';
import { buildSupportMailtoUrl } from '../../lib/support/contactSupport';
import { logError } from '../../telemetry/logger';
import { type ColorTokens, radius } from '../../theme/colors';
import { fonts } from '../../theme/typography';
import { spacing } from '../../theme/spacing';
import { Button } from '../ui/Button';
import { DeveloperFeedbackPlaceholder } from './DeveloperFeedbackPlaceholder';

type Props = {
  /** Si false, no renderiza el título de sección (p. ej. dentro de otra pantalla). */
  showSectionTitle?: boolean;
  /** Intro C14 bajo el título / shell. Default false. */
  showIntro?: boolean;
  /** Telegram + mailto (C6). Default true. */
  showSupportChannels?: boolean;
  /** Placeholder comentarios desarrollador (C18). Default true. */
  showDeveloperFeedback?: boolean;
};

export function ContactActions({
  showSectionTitle = true,
  showIntro = false,
  showSupportChannels = true,
  showDeveloperFeedback = true,
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { email: supportEmail, telegramUrl, loading } = useSupportContact();

  const openTelegram = () => {
    void Linking.openURL(telegramUrl).catch((err) => {
      logError(err, 'contact.telegram');
      showMessageToast(t('contacts_open_failed'), 'error');
    });
  };

  const openEmail = () => {
    if (!supportEmail) {
      showMessageToast(t('contacts_email_missing'), 'info');
      return;
    }
    const mailto = buildSupportMailtoUrl(supportEmail, t('contacts_email_subject'));
    void Linking.openURL(mailto).catch((err) => {
      logError(err, 'contact.mailto');
      showMessageToast(t('contacts_open_failed'), 'error');
    });
  };

  const onlyFeedback = showDeveloperFeedback && !showSupportChannels;

  return (
    <View testID="contact-actions" style={styles.wrap}>
      {showSectionTitle ? (
        <Text style={styles.sectionTitle}>{t('contacts_title')}</Text>
      ) : null}

      {showIntro ? (
        <Text style={styles.intro} testID="contacts-intro">
          {t('contacts_intro')}
        </Text>
      ) : null}

      {showSupportChannels ? (
        <View style={styles.card}>
          <View style={styles.channel}>
            <Button
              variant="outline"
              onPress={openTelegram}
              testID="contacts-telegram"
              accessibilityLabel={t('contacts_telegram')}
            >
              <FontAwesome name="telegram" size={18} color={colors.foreground} />
              <Text style={styles.channelLabel}>{t('contacts_telegram')}</Text>
            </Button>
            <Text style={styles.hint}>{t('contacts_telegram_hint')}</Text>
          </View>
          <View style={styles.channel}>
            <Button
              variant="outline"
              onPress={openEmail}
              disabled={loading && !supportEmail}
              testID="contacts-email"
              accessibilityLabel={t('contacts_email')}
            >
              <Ionicons name="mail" size={18} color={colors.foreground} />
              <Text style={styles.channelLabel}>{t('contacts_email')}</Text>
            </Button>
            <Text style={styles.hint} testID="contacts-email-value">
              {loading && !supportEmail
                ? t('contacts_email_loading')
                : (supportEmail ?? t('contacts_email_unavailable'))}
            </Text>
          </View>
        </View>
      ) : null}

      {showDeveloperFeedback ? (
        <View testID="contact-developer-feedback">
          <DeveloperFeedbackPlaceholder showIcon={onlyFeedback} />
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: { gap: 10 },
    sectionTitle: {
      fontFamily: fonts.semibold,
      fontSize: 14,
      color: colors.mutedForeground,
      marginTop: spacing.sm,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    },
    intro: {
      fontFamily: fonts.regular,
      fontSize: 14,
      color: colors.mutedForeground,
      lineHeight: 20,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      gap: 14,
    },
    channel: { gap: 6 },
    channelLabel: {
      fontFamily: fonts.medium,
      fontSize: 14,
      color: colors.foreground,
    },
    hint: {
      fontFamily: fonts.regular,
      fontSize: 12,
      color: colors.mutedForeground,
      paddingHorizontal: 2,
    },
  });
}
