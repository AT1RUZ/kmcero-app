import {
  MARK_READ_MUTATION_VARIANTS,
  normalizeBuyerNotification,
  normalizeUnreadCount,
} from './notifications';

describe('normalizeUnreadCount (C2 badge)', () => {
  it('floorea enteros no negativos', () => {
    expect(normalizeUnreadCount(3.9)).toBe(3);
    expect(normalizeUnreadCount(0)).toBe(0);
  });

  it('usa fallback si el valor no es número finito', () => {
    expect(normalizeUnreadCount(undefined, 7)).toBe(7);
    expect(normalizeUnreadCount('9', 2)).toBe(2);
    expect(normalizeUnreadCount(Number.NaN, 1)).toBe(1);
  });
});

describe('normalizeBuyerNotification', () => {
  it('normaliza campos buyer mínimos', () => {
    expect(
      normalizeBuyerNotification({
        id: 'n1',
        type: 'ORDER',
        title: 'Pedido',
        message: 'Listo',
        read: false,
        createdAt: '2026-01-01T00:00:00.000Z',
      }),
    ).toEqual({
      id: 'n1',
      type: 'ORDER',
      title: 'Pedido',
      message: 'Listo',
      read: false,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });

  it('rechaza sin id y tolera createdAt numérico', () => {
    expect(normalizeBuyerNotification({ title: 'x' })).toBeNull();
    const n = normalizeBuyerNotification({
      id: 'n2',
      read: 1,
      createdAt: 1_700_000_000_000,
    });
    expect(n?.id).toBe('n2');
    expect(n?.read).toBe(true);
    expect(n?.createdAt).toMatch(/^\d{4}-/);
  });

  it('acepta id numérico', () => {
    expect(normalizeBuyerNotification({ id: 42, read: false })?.id).toBe('42');
  });
});

describe('MARK_READ_MUTATION_VARIANTS', () => {
  it('prioriza selection set (Notification) y contempla ID!/String!', () => {
    expect(MARK_READ_MUTATION_VARIANTS[0]).toMatch(/\$id: ID!/);
    expect(MARK_READ_MUTATION_VARIANTS[0]).toMatch(/\{\s*id\s+read\s*\}/);
    expect(MARK_READ_MUTATION_VARIANTS[1]).toMatch(/\$id: String!/);
    expect(MARK_READ_MUTATION_VARIANTS.some((q) => /markNotificationAsRead\(id: \$id\)\s*$/m.test(q.trim()) || /markNotificationAsRead\(id: \$id\)\s*\n\s*\}/.test(q))).toBe(true);
  });
});
