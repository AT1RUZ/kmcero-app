/**
 * Catálogo del hub «Más» (C4): grupos + filas con icono → section / acción.
 * Las pantallas hijas viven bajo `cuenta.section`; pedidos es shortcut de tab.
 */

import type { I18nKey } from '../i18n';
import type { CuentaSection } from './types';

export type CuentaHubAction =
  | { kind: 'section'; section: CuentaSection }
  | { kind: 'orders' };

/** Nombres Ionicons usados en el hub (tipado estrecho para evitar glyphMap gigante). */
export type CuentaHubIcon =
  | 'person-outline'
  | 'location-outline'
  | 'receipt-outline'
  | 'chatbubbles-outline'
  | 'bulb-outline'
  | 'notifications-outline'
  | 'settings-outline';

export type CuentaHubRow = {
  id: string;
  icon: CuentaHubIcon;
  labelKey: I18nKey;
  action: CuentaHubAction;
  testID: string;
};

export type CuentaHubGroup = {
  id: string;
  titleKey: I18nKey;
  rows: CuentaHubRow[];
};

export const CUENTA_SECTIONS: readonly CuentaSection[] = [
  'profile',
  'addresses',
  'notifications',
  'settings',
  'contacts',
  'developerFeedback',
] as const;

export function isCuentaSection(value: unknown): value is CuentaSection {
  return typeof value === 'string' && (CUENTA_SECTIONS as readonly string[]).includes(value);
}

/** Título de la pantalla hija (header). */
export function cuentaSectionTitleKey(section: CuentaSection): I18nKey {
  switch (section) {
    case 'profile':
      return 'account_profile_section';
    case 'addresses':
      return 'account_addresses_section';
    case 'notifications':
      return 'notif_title';
    case 'settings':
      return 'account_section_config';
    case 'contacts':
      return 'contacts_title';
    case 'developerFeedback':
      return 'dev_feedback_title';
  }
}

/** Menú hub con jerarquía (grupos). No lista plana. */
export const CUENTA_HUB_GROUPS: readonly CuentaHubGroup[] = [
  {
    id: 'account',
    titleKey: 'more_group_account',
    rows: [
      {
        id: 'profile',
        icon: 'person-outline',
        labelKey: 'more_profile',
        action: { kind: 'section', section: 'profile' },
        testID: 'more-hub-profile',
      },
      {
        id: 'addresses',
        icon: 'location-outline',
        labelKey: 'more_addresses',
        action: { kind: 'section', section: 'addresses' },
        testID: 'more-hub-addresses',
      },
      {
        id: 'orders',
        icon: 'receipt-outline',
        labelKey: 'more_orders',
        action: { kind: 'orders' },
        testID: 'more-hub-orders',
      },
    ],
  },
  {
    id: 'support',
    titleKey: 'more_group_support',
    rows: [
      {
        id: 'contacts',
        icon: 'chatbubbles-outline',
        labelKey: 'more_contacts',
        action: { kind: 'section', section: 'contacts' },
        testID: 'more-hub-contacts',
      },
      {
        id: 'developerFeedback',
        icon: 'bulb-outline',
        labelKey: 'more_dev_feedback',
        action: { kind: 'section', section: 'developerFeedback' },
        testID: 'more-hub-developer-feedback',
      },
    ],
  },
  {
    id: 'app',
    titleKey: 'more_group_app',
    rows: [
      {
        id: 'notifications',
        icon: 'notifications-outline',
        labelKey: 'notif_open',
        action: { kind: 'section', section: 'notifications' },
        testID: 'more-hub-notifications',
      },
      {
        id: 'settings',
        icon: 'settings-outline',
        labelKey: 'more_config',
        action: { kind: 'section', section: 'settings' },
        testID: 'more-hub-settings',
      },
    ],
  },
];
