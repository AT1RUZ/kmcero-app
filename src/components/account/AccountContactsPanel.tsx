/**
 * Pantalla hija hub Más → Contactos (C6).
 * Preferir `ContactsScreen` desde AccountScreen; este panel queda como wrapper liviano.
 */

import React from 'react';
import { ContactsScreen } from '../../screens/ContactsScreen';

type Props = {
  onBack: () => void;
};

export function AccountContactsPanel({ onBack }: Props) {
  return <ContactsScreen onBack={onBack} />;
}
