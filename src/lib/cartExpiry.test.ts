import {
  cartExpiryRemainingSec,
  formatCartExpiryCountdown,
  isCartExpired,
  parseCartExpiresAt,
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

  it('formatCartExpiryCountdown formatea m:ss y clampa a 0', () => {
    expect(formatCartExpiryCountdown('2026-03-10T12:05:09.000Z', NOW)).toBe('5:09');
    expect(formatCartExpiryCountdown('2026-03-10T11:00:00.000Z', NOW)).toBe('0:00');
    expect(cartExpiryRemainingSec('2026-03-10T12:01:30.000Z', NOW)).toBe(90);
    expect(formatCartExpiryCountdown(undefined, NOW)).toBeNull();
  });
});
