/**
 * Pantalla hija hub Más → Comentarios al desarrollador (C18).
 * Shell + placeholder; sin API de comentarios.
 */

import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { t } from '../../i18n';
import { spacing } from '../../theme/spacing';
import { AccountPanelShell } from './AccountPanelShell';
import { DeveloperFeedbackPlaceholder } from './DeveloperFeedbackPlaceholder';

type Props = {
  onBack: () => void;
};

export function DevFeedbackPanel({ onBack }: Props) {
  return (
    <AccountPanelShell
      title={t('dev_feedback_title')}
      onBack={onBack}
      testID="dev-feedback-panel"
    >
      <ScrollView contentContainerStyle={styles.body}>
        <DeveloperFeedbackPlaceholder showIcon />
      </ScrollView>
    </AccountPanelShell>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
});
