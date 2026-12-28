import {
  CUENTA_HUB_GROUPS,
  CUENTA_SECTIONS,
  cuentaSectionTitleKey,
  hidesTabBar,
  isCuentaSection,
} from './cuentaHub';
import { adjacentTab, swipeDirectionFromGesture } from './tabSwipe';

describe('cuentaHub (C4)', () => {
  it('reconoce sections válidas e inválidas', () => {
    expect(isCuentaSection('profile')).toBe(true);
    expect(isCuentaSection('developerFeedback')).toBe(true);
    expect(isCuentaSection('orders')).toBe(false);
    expect(isCuentaSection(undefined)).toBe(false);
    expect(isCuentaSection('')).toBe(false);
    expect(CUENTA_SECTIONS).toHaveLength(7);
  });

  it('mapea títulos de pantalla hija', () => {
    expect(cuentaSectionTitleKey('profile')).toBe('account_profile_section');
    expect(cuentaSectionTitleKey('contacts')).toBe('contacts_title');
    expect(cuentaSectionTitleKey('developerFeedback')).toBe('dev_feedback_title');
    expect(cuentaSectionTitleKey('notifications')).toBe('notif_title');
  });

  it('expone hub con jerarquía (grupos + filas icono → section)', () => {
    expect(CUENTA_HUB_GROUPS.map((g) => g.id)).toEqual(['account', 'support', 'app']);
    const rows = CUENTA_HUB_GROUPS.flatMap((g) => g.rows);
    const hubSections = rows
      .filter((r) => r.action.kind === 'section')
      .map((r) => r.action.section);
    expect(hubSections).toEqual([
      'profile',
      'addresses',
      'contacts',
      'developerFeedback',
      'settings',
    ]);
    // Actualizaciones vive en Configuración; la sección queda solo como deep-link de notificación.
    expect(hubSections).not.toContain('updates');
    expect(isCuentaSection('updates')).toBe(true);
    // Pedidos / Notificaciones: fuera del hub; notifications sigue como section (deep-link).
    expect(hubSections).not.toContain('notifications');
    expect(isCuentaSection('notifications')).toBe(true);
    for (const row of rows) {
      expect(row.icon).toBeTruthy();
      expect(row.descriptionKey).toBeTruthy();
      expect(row.testID.startsWith('more-hub-')).toBe(true);
    }
  });

  it('oculta la pill solo en las pantallas hijas del hub', () => {
    // Hub «Más» (sin section): la pill sigue visible.
    expect(hidesTabBar('cuenta', undefined)).toBe(false);
    expect(hidesTabBar('cuenta', null)).toBe(false);
    expect(hidesTabBar('cuenta', 'inventada')).toBe(false);
    // Cada hija del hub esconde la pill.
    for (const section of CUENTA_SECTIONS) {
      expect(hidesTabBar('cuenta', section)).toBe(true);
    }
    // En las otras tabs el navbar siempre está.
    expect(hidesTabBar('shop', 'profile')).toBe(false);
    expect(hidesTabBar('pedidos', 'settings')).toBe(false);
  });
});

describe('swipe entre pestañas (Tienda → Pedidos → Más)', () => {
  it('reconoce swipe horizontal dominante y descarta gestos verticales/cortos', () => {
    expect(swipeDirectionFromGesture(-80, 10)).toBe('left');
    expect(swipeDirectionFromGesture(80, -10)).toBe('right');
    expect(swipeDirectionFromGesture(20, 5)).toBeNull();
    expect(swipeDirectionFromGesture(80, 90)).toBeNull();
    // Flick corto pero rápido.
    expect(swipeDirectionFromGesture(-30, 2, -0.6)).toBe('left');
  });

  it('avanza/retrocede en orden sin dar la vuelta en los extremos', () => {
    expect(adjacentTab('shop', 'left')).toBe('pedidos');
    expect(adjacentTab('pedidos', 'left')).toBe('cuenta');
    expect(adjacentTab('cuenta', 'right')).toBe('pedidos');
    expect(adjacentTab('pedidos', 'right')).toBe('shop');
    expect(adjacentTab('shop', 'right')).toBeNull();
    expect(adjacentTab('cuenta', 'left')).toBeNull();
  });
});
