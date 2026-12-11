import {
  CUENTA_HUB_GROUPS,
  CUENTA_SECTIONS,
  cuentaSectionTitleKey,
  isCuentaSection,
} from './cuentaHub';

describe('cuentaHub (C4)', () => {
  it('reconoce sections válidas e inválidas', () => {
    expect(isCuentaSection('profile')).toBe(true);
    expect(isCuentaSection('developerFeedback')).toBe(true);
    expect(isCuentaSection('orders')).toBe(false);
    expect(isCuentaSection(undefined)).toBe(false);
    expect(isCuentaSection('')).toBe(false);
    expect(CUENTA_SECTIONS).toHaveLength(6);
  });

  it('mapea títulos de pantalla hija', () => {
    expect(cuentaSectionTitleKey('profile')).toBe('account_profile_section');
    expect(cuentaSectionTitleKey('contacts')).toBe('contacts_title');
    expect(cuentaSectionTitleKey('developerFeedback')).toBe('dev_feedback_title');
    expect(cuentaSectionTitleKey('notifications')).toBe('notif_title');
  });

  it('expone hub con jerarquía (grupos + filas icono → section/orders)', () => {
    expect(CUENTA_HUB_GROUPS.map((g) => g.id)).toEqual(['account', 'support', 'app']);
    const rows = CUENTA_HUB_GROUPS.flatMap((g) => g.rows);
    expect(rows.some((r) => r.action.kind === 'orders')).toBe(true);
    for (const section of CUENTA_SECTIONS) {
      expect(rows.some((r) => r.action.kind === 'section' && r.action.section === section)).toBe(
        true,
      );
    }
    for (const row of rows) {
      expect(row.icon).toBeTruthy();
      expect(row.testID.startsWith('more-hub-')).toBe(true);
    }
  });
});
