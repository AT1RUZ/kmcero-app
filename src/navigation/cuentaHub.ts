/**
 * Catálogo del hub «Más» (C4): grupos + filas con icono → section.
 * Las pantallas hijas viven bajo `cuenta.section`.
 * Pedidos / Notificaciones no van en el hub (tab Pedidos y campana / deep-link).
 */

import type { I18nKey } from '../i18n';
import type { BuyerTab, CuentaSection } from './types';

export type CuentaHubAction = { kind: 'section'; section: CuentaSection };

/** Nombres Ionicons usados en el hub (tipado estrecho para evitar glyphMap gigante). */
export type CuentaHubIcon =
  | 'person-outline'
  | 'location-outline'
  | 'chatbubbles-outline'
  | 'bulb-outline'
  | 'settings-outline';

export type CuentaHubRow = {
  id: string;
  icon: CuentaHubIcon;
  labelKey: I18nKey;
  /** Texto corto bajo el título (qué permite la opción). */
  descriptionKey: I18nKey;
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
  'updates',
  'contacts',
  'developerFeedback',
] as const;

export function isCuentaSection(value: unknown): value is CuentaSection {
  return typeof value === 'string' && (CUENTA_SECTIONS as readonly string[]).includes(value);
}

/**
 * El navbar flotante no cumple función en las pantallas hijas del hub «Más»
 * (perfil, direcciones, soporte, comentarios, configuración…): todas tienen su
 * propio botón atrás, así que se oculta mientras haya una `section` abierta.
 */
export function hidesTabBar(activeTab: BuyerTab, section: unknown): boolean {
  return activeTab === 'cuenta' && isCuentaSection(section);
}

/** Título de la pantalla hija (cuerpo, bajo ShopHeader). */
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
    case 'updates':
      return 'updates_title';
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
        descriptionKey: 'more_profile_desc',
        action: { kind: 'section', section: 'profile' },
        testID: 'more-hub-profile',
      },
      {
        id: 'addresses',
        icon: 'location-outline',
        labelKey: 'more_addresses',
        descriptionKey: 'more_addresses_desc',
        action: { kind: 'section', section: 'addresses' },
        testID: 'more-hub-addresses',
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
        descriptionKey: 'more_contacts_desc',
        action: { kind: 'section', section: 'contacts' },
        testID: 'more-hub-contacts',
      },
      {
        id: 'developerFeedback',
        icon: 'bulb-outline',
        labelKey: 'more_dev_feedback',
        descriptionKey: 'more_dev_feedback_desc',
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
        id: 'settings',
        icon: 'settings-outline',
        labelKey: 'more_config',
        descriptionKey: 'more_config_desc',
        action: { kind: 'section', section: 'settings' },
        testID: 'more-hub-settings',
      },
    ],
  },
];
