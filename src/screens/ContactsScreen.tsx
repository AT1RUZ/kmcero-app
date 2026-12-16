/**
 * Soporte (C6 / C14): Telegram + mailto + formulario POST /api/contact.
 * Embebible desde el hub «Más» (sin ruta App propia). C18 queda en pantalla hija aparte.
 * ShopHeader lo aporta AccountScreen; este panel solo cuerpo + atrás.
 */

import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { AccountPanelShell } from '../components/account/AccountPanelShell';
import { ContactActions } from '../components/account/ContactActions';
import { SupportContactForm } from '../components/account/SupportContactForm';
import { t } from '../i18n';
import { spacing } from '../theme/spacing';

type Props = {
  onBack: () => void;
};

export function ContactsScreen({ onBack }: Props) {
  return (
    <AccountPanelShell title={t('contacts_title')} onBack={onBack} testID="contacts-screen">
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <ScrollView
          contentContainerStyle={styles.body}
          testID="contacts-scroll"
          keyboardShouldPersistTaps="handled"
        >
          <ContactActions
            showSectionTitle={false}
            showIntro
            showDeveloperFeedback={false}
          />
          <SupportContactForm />
        </ScrollView>
      </KeyboardAvoidingView>
    </AccountPanelShell>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  /** Pantalla hija del hub «Más»: sin BottomPill, basta el aire final. */
  body: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.xl * 2,
    gap: 12,
  },
});
