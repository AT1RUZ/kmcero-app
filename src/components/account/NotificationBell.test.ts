import { formatUnreadBadge } from './NotificationBell';

describe('formatUnreadBadge (C2)', () => {
  it('oculta badge si no hay unread', () => {
    expect(formatUnreadBadge(0)).toBeNull();
    expect(formatUnreadBadge(-1)).toBeNull();
  });

  it('muestra el número exacto de 1 a 9', () => {
    expect(formatUnreadBadge(1)).toBe('1');
    expect(formatUnreadBadge(9)).toBe('9');
  });

  it('usa estilo 9+ si ≥10', () => {
    expect(formatUnreadBadge(10)).toBe('9+');
    expect(formatUnreadBadge(99)).toBe('9+');
  });
});
