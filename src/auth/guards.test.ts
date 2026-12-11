import { canAccessShop, canBrowseShopDemo, resolveBootScreen, type SessionSnapshot } from './guards';

function base(partial: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    status: 'unauthenticated',
    user: null,
    hasToken: false,
    emailVerified: false,
    banInfo: null,
    ...partial,
  };
}

describe('auth guards', () => {
  it('canAccessShop requiere sesión verificada', () => {
    expect(
      canAccessShop(
        base({
          status: 'authenticated',
          hasToken: true,
          emailVerified: true,
        }),
      ),
    ).toBe(true);
    expect(
      canAccessShop(
        base({
          status: 'authenticated',
          hasToken: true,
          emailVerified: false,
        }),
      ),
    ).toBe(false);
  });

  it('resolveBootScreen prioriza ban > verify > login (auth gate shop por defecto)', () => {
    const prev = process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP;
    delete process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP;
    expect(resolveBootScreen(base({ status: 'banned', banInfo: { banned: true } }))).toBe(
      'cuentaSuspendida',
    );
    expect(resolveBootScreen(base())).toBe('login');
    expect(
      resolveBootScreen(
        base({
          status: 'authenticated',
          hasToken: true,
          emailVerified: false,
        }),
      ),
    ).toBe('verificarEmail');
    expect(
      resolveBootScreen(
        base({
          status: 'authenticated',
          hasToken: true,
          emailVerified: true,
        }),
      ),
    ).toBe('shop');
    if (prev === undefined) delete process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP;
    else process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP = prev;
  });

  it('EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP=false permite shop anónimo', () => {
    const prev = process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP;
    process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP = 'false';
    expect(resolveBootScreen(base())).toBe('shop');
    expect(
      resolveBootScreen(
        base({
          status: 'authenticated',
          hasToken: true,
          emailVerified: true,
        }),
      ),
    ).toBe('shop');
    if (prev === undefined) delete process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP;
    else process.env.EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP = prev;
  });

  it('canBrowseShopDemo permite anónimos', () => {
    expect(canBrowseShopDemo(base())).toBe(true);
    expect(canBrowseShopDemo(base({ status: 'banned', banInfo: { banned: true } }))).toBe(false);
  });
});
