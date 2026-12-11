/**
 * Contactos de soporte (C6 / C14): Telegram + email mailto.
 * Embebible desde el hub «Más» (sin ruta App propia). C18 queda en pantalla hija aparte.
 */

import React from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { AccountPanelShell } from '../components/account/AccountPanelShell';
import { ContactActions } from '../components/account/ContactActions';
import { t } from '../i18n';
import { spacing } from '../theme/spacing';

type Props = {
  onBack: () => void;
};

export function ContactsScreen({ onBack }: Props) {
  return (
    <AccountPanelShell title={t('contacts_title')} onBack={onBack} testID="contacts-screen">
      <ScrollView contentContainerStyle={styles.body} testID="contacts-scroll">
        <ContactActions
          showSectionTitle={false}
          showIntro
          showDeveloperFeedback={false}
        />
      </ScrollView>
    </AccountPanelShell>
  );
}

const styles = StyleSheet.create({
  body: { padding: spacing.lg, gap: 12, paddingBottom: spacing.xl * 2 },
});
