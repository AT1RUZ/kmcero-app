import {
  cartExpiryRemainingSec,
  earliestCartItemExpiresAt,
  formatCartExpiryCountdown,
  isCartExpired,
  parseCartExpiresAt,
  resolveCartExpiryFooter,
} from './cartExpiry';

describe('cartExpiry', () => {
  const NOW = Date.parse('2026-03-10T12:00:00.000Z');

  it('parseCartExpiresAt valida ISO', () => {
    expect(parseCartExpiresAt('2026-03-10T12:05:00.000Z')).toBe(
      Date.parse('2026-03-10T12:05:00.000Z'),
    );
    expect(parseCartExpiresAt(null)).toBeNull();
    expect(parseCartExpiresAt(undefined)).toBeNull();
    expect(parseCartExpiresAt('no-date')).toBeNull();
  });

  it('isCartExpired solo con fecha pasada', () => {
    expect(isCartExpired('2026-03-10T11:59:59.000Z', NOW)).toBe(true);
    expect(isCartExpired('2026-03-10T12:00:00.000Z', NOW)).toBe(true);
    expect(isCartExpired('2026-03-10T12:00:01.000Z', NOW)).toBe(false);
    expect(isCartExpired(null, NOW)).toBe(false);
  });

  it('formatCartExpiryCountdown formatea MM:SS y clampa a 00:00', () => {
    expect(formatCartExpiryCountdown('2026-03-10T12:05:09.000Z', NOW)).toBe('05:09');
    expect(formatCartExpiryCountdown('2026-03-10T11:00:00.000Z', NOW)).toBe('00:00');
    expect(cartExpiryRemainingSec('2026-03-10T12:01:30.000Z', NOW)).toBe(90);
    expect(formatCartExpiryCountdown(undefined, NOW)).toBeNull();
  });

  it('earliestCartItemExpiresAt elige la fecha más temprana válida', () => {
    expect(earliestCartItemExpiresAt([])).toBeNull();
    expect(
      earliestCartItemExpiresAt([
        { expiresAt: '2030-01-01T00:10:00Z' },
        { expiresAt: null },
        { expiresAt: '2030-01-01T00:05:00Z' },
        { expiresAt: 'bad' },
      ]),
    ).toBe('2030-01-01T00:05:00Z');
  });

  it('resolveCartExpiryFooter: countdown o expired encima del total (C19)', () => {
    expect(resolveCartExpiryFooter('2026-03-10T12:05:09.000Z', 0, NOW)).toBeNull();
    expect(resolveCartExpiryFooter(null, 2, NOW)).toBeNull();
    expect(resolveCartExpiryFooter('2026-03-10T12:05:09.000Z', 2, NOW)).toEqual({
      kind: 'countdown',
      label: '05:09',
    });
    expect(resolveCartExpiryFooter('2026-03-10T11:59:00.000Z', 1, NOW)).toEqual({
      kind: 'expired',
    });
  });
});
