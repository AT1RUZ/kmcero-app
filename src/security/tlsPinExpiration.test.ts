/**
 * Expiración configurable del pin-set TLS (plugin de build + lectura en runtime).
 * @jest-environment node
 */

type ExpirationHelper = {
  parseTlsPinExpiration: (raw?: string | null) => string | null;
  isTlsPinSetExpired: (date: string | null, now?: number) => boolean;
  resolveTlsPinExpirationForBuild: (
    raw?: string | null,
    now?: number,
  ) => { expiration: string | null; warning: string | null };
  WARN_DAYS_BEFORE: number;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const helper = require('../../plugins/tlsPinExpiration') as ExpirationHelper;

const NOW = Date.UTC(2026, 11, 4, 12, 0, 0);

describe('parseTlsPinExpiration', () => {
  it('vacío o ausente → sin expiración', () => {
    expect(helper.parseTlsPinExpiration(undefined)).toBeNull();
    expect(helper.parseTlsPinExpiration('  ')).toBeNull();
  });

  it('acepta YYYY-MM-DD real', () => {
    expect(helper.parseTlsPinExpiration(' 2027-06-30 ')).toBe('2027-06-30');
    expect(helper.parseTlsPinExpiration('2028-02-29')).toBe('2028-02-29');
  });

  it('rechaza formatos ambiguos y fechas imposibles', () => {
    expect(() => helper.parseTlsPinExpiration('30/06/2027')).toThrow(/YYYY-MM-DD/);
    expect(() => helper.parseTlsPinExpiration('2027-6-30')).toThrow(/YYYY-MM-DD/);
    expect(() => helper.parseTlsPinExpiration('2027-06-30T00:00')).toThrow(/YYYY-MM-DD/);
    expect(() => helper.parseTlsPinExpiration('2027-02-30')).toThrow(/fecha real/);
    expect(() => helper.parseTlsPinExpiration('2027-13-01')).toThrow(/fecha real/);
  });
});

describe('isTlsPinSetExpired', () => {
  it('el día de expiración aún cuenta como vigente', () => {
    expect(helper.isTlsPinSetExpired('2026-12-04', NOW)).toBe(false);
    expect(helper.isTlsPinSetExpired('2026-12-03', NOW)).toBe(true);
    expect(helper.isTlsPinSetExpired(null, NOW)).toBe(false);
  });
});

describe('resolveTlsPinExpirationForBuild', () => {
  it('sin fecha: build permitido con aviso del riesgo de bloqueo', () => {
    const r = helper.resolveTlsPinExpirationForBuild('', NOW);
    expect(r.expiration).toBeNull();
    expect(r.warning).toMatch(/no caduca/);
  });

  it('fecha pasada: falla el build (sería publicar sin pinning)', () => {
    expect(() => helper.resolveTlsPinExpirationForBuild('2026-01-01', NOW)).toThrow(/ya ha pasado/);
  });

  it('fecha cercana: aviso; lejana: sin aviso', () => {
    expect(helper.resolveTlsPinExpirationForBuild('2027-01-10', NOW).warning).toMatch(/caduca en/);
    expect(helper.resolveTlsPinExpirationForBuild('2027-12-31', NOW)).toEqual({
      expiration: '2027-12-31',
      warning: null,
    });
  });
});

describe('network_security_config generado', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const plugin = require('../../plugins/withSslPinning') as {
    buildNetworkSecurityXml: (host: string, pins: string[], expiration?: string | null) => string;
  };

  it('incluye expiration en el pin-set cuando está configurada', () => {
    const xml = plugin.buildNetworkSecurityXml('www.kmcero.cu', ['A=', 'B='], '2027-12-31');
    expect(xml).toContain('<pin-set expiration="2027-12-31">');
    expect(xml).toContain('cleartextTrafficPermitted="false"');
  });

  it('sin expiración el pin-set no lleva atributo', () => {
    const xml = plugin.buildNetworkSecurityXml('www.kmcero.cu', ['A=', 'B=']);
    expect(xml).toContain('<pin-set>');
  });
});

describe('tlsPin runtime', () => {
  const original = {
    enable: process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING,
    exp: process.env.EXPO_PUBLIC_TLS_PIN_EXPIRATION,
  };

  function load() {
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./tlsPin') as typeof import('./tlsPin');
  }

  afterEach(() => {
    if (original.enable === undefined) delete process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING;
    else process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = original.enable;
    if (original.exp === undefined) delete process.env.EXPO_PUBLIC_TLS_PIN_EXPIRATION;
    else process.env.EXPO_PUBLIC_TLS_PIN_EXPIRATION = original.exp;
    jest.resetModules();
  });

  it('coincide con el helper del plugin', () => {
    process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = 'true';
    process.env.EXPO_PUBLIC_TLS_PIN_EXPIRATION = '2026-12-03';
    const tls = load();
    expect(tls.getTlsPinExpiration()).toBe('2026-12-03');
    expect(tls.isTlsPinSetExpired(NOW)).toBe(helper.isTlsPinSetExpired('2026-12-03', NOW));
    expect(tls.isTlsPinSetExpired(NOW)).toBe(true);
  });

  it('con pinning desactivado nunca informa caducidad', () => {
    process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = 'false';
    process.env.EXPO_PUBLIC_TLS_PIN_EXPIRATION = '2020-01-01';
    expect(load().isTlsPinSetExpired(NOW)).toBe(false);
  });

  it('formato inválido en runtime se ignora', () => {
    process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = 'true';
    process.env.EXPO_PUBLIC_TLS_PIN_EXPIRATION = '31/12/2027';
    expect(load().getTlsPinExpiration()).toBeNull();
  });
});
