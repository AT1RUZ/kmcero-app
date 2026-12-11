import { buildNotificationsStreamUrl, resolveSinceCursorMs } from './sseSince';

describe('buildNotificationsStreamUrl (C3 since)', () => {
  it('abre stream sin query si no hay cursor', () => {
    expect(buildNotificationsStreamUrl('https://www.kmcero.cu')).toBe(
      'https://www.kmcero.cu/api/notifications/stream',
    );
    expect(buildNotificationsStreamUrl('https://www.kmcero.cu/', null)).toBe(
      'https://www.kmcero.cu/api/notifications/stream',
    );
  });

  it('añade ?since= con epoch ms válido', () => {
    expect(buildNotificationsStreamUrl('https://www.kmcero.cu', '1700000000000')).toBe(
      'https://www.kmcero.cu/api/notifications/stream?since=1700000000000',
    );
  });

  it('ignora since no numérico', () => {
    expect(buildNotificationsStreamUrl('https://www.kmcero.cu', 'abc')).toBe(
      'https://www.kmcero.cu/api/notifications/stream',
    );
  });
});

describe('resolveSinceCursorMs', () => {
  it('prefiere timestamp del payload', () => {
    expect(resolveSinceCursorMs({ timestamp: 1_700_000_000_123 }, 99)).toBe(1_700_000_000_123);
  });

  it('usa createdAt ISO o numérico si no hay timestamp', () => {
    expect(resolveSinceCursorMs({ createdAt: 1_700_000_000_000 }, 1)).toBe(1_700_000_000_000);
    expect(resolveSinceCursorMs({ createdAt: '2024-01-01T00:00:00.000Z' }, 1)).toBe(
      Date.parse('2024-01-01T00:00:00.000Z'),
    );
  });

  it('cae a fallback si no hay cursor en el evento', () => {
    expect(resolveSinceCursorMs({}, 42)).toBe(42);
  });
});
