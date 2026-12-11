import { normalizeBuyerNotification } from './notifications';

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
});
