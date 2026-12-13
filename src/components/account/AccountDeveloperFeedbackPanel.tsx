/**
 * Contenido hijo hub Más → Comentarios al desarrollador (C18 / P2.3).
 * ShopHeader + shell (atrás / título en cuerpo) lo pone AccountScreen.
 */

import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { spacing } from '../../theme/spacing';
import { DeveloperFeedbackPlaceholder } from './DeveloperFeedbackPlaceholder';

export function AccountDeveloperFeedbackPanel() {
  return (
    <ScrollView contentContainerStyle={styles.body} testID="account-developer-feedback-panel">
      <DeveloperFeedbackPlaceholder showIcon />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: 10, paddingBottom: spacing.xl * 2 },
});
