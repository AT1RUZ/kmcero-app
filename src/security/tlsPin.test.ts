/**
 * TLS pinning config (06 §8.1): flag ON exige leaf + backup.
 * @jest-environment node
 */

describe('assertTlsPinningConfig', () => {
  const original = {
    enable: process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING,
    pins: process.env.EXPO_PUBLIC_TLS_PINS,
  };

  function loadTlsPin() {
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('./tlsPin') as typeof import('./tlsPin');
  }

  afterEach(() => {
    if (original.enable === undefined) delete process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING;
    else process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = original.enable;
    if (original.pins === undefined) delete process.env.EXPO_PUBLIC_TLS_PINS;
    else process.env.EXPO_PUBLIC_TLS_PINS = original.pins;
    jest.resetModules();
  });

  it('no exige pins si el flag está off', () => {
    process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = 'false';
    delete process.env.EXPO_PUBLIC_TLS_PINS;
    const { assertTlsPinningConfig } = loadTlsPin();
    expect(() => assertTlsPinningConfig()).not.toThrow();
  });

  it('falla con flag on y menos de 2 pins', () => {
    process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = 'true';
    process.env.EXPO_PUBLIC_TLS_PINS = 'AAAAOnlyOnePin=======';
    const { assertTlsPinningConfig } = loadTlsPin();
    expect(() => assertTlsPinningConfig()).toThrow(/≥2 pins|backup/i);
  });

  it('acepta leaf + backup', () => {
    process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING = 'true';
    process.env.EXPO_PUBLIC_TLS_PINS =
      'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=,BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB=';
    const { assertTlsPinningConfig, getTlsPins } = loadTlsPin();
    expect(getTlsPins()).toHaveLength(2);
    expect(() => assertTlsPinningConfig()).not.toThrow();
  });
});
