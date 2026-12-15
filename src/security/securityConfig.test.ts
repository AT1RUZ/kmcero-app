/**
 * Uses jest-expo default ReactNativeEnvironment (extends NodeEnvironment).
 */

import {
  allowDevSecurityFallbacks,
  ENABLE_ATTEST_BYPASS,
  getAppEnv,
  getDevAttestBypassToken,
  getDevOnlyHmacSecret,
  getDevOnlySigningCertSha256Hex,
  isProductionAppEnv,
} from './securityConfig';

describe('securityConfig producción vs emergencia local', () => {
  const saved: Record<string, string | undefined> = {};

  function snap(keys: string[]) {
    for (const k of keys) saved[k] = process.env[k];
  }

  function restore() {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }

  beforeEach(() => {
    snap([
      'APP_ENV',
      'EXPO_PUBLIC_APP_ENV',
      'EXPO_PUBLIC_DEV_APP_HMAC',
      'EXPO_PUBLIC_DEV_CERT_SHA256',
      'EXPO_PUBLIC_DEV_BYPASS_TOKEN',
      'EXPO_PUBLIC_DISPATCHER_BYPASS_TOKEN',
    ]);
  });

  afterEach(() => {
    restore();
  });

  it('con APP_ENV=production bloquea EXPO_PUBLIC_DEV_* y bypass', () => {
    process.env.APP_ENV = 'production';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    process.env.EXPO_PUBLIC_DEV_APP_HMAC = 'secreto-dev';
    process.env.EXPO_PUBLIC_DEV_CERT_SHA256 = 'ab'.repeat(32);
    process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN = 'bypass-token';
    process.env.EXPO_PUBLIC_DISPATCHER_BYPASS_TOKEN = 'dispatcher-bypass';

    expect(isProductionAppEnv()).toBe(true);
    expect(allowDevSecurityFallbacks()).toBe(false);
    expect(ENABLE_ATTEST_BYPASS).toBe(false);
    expect(getDevAttestBypassToken()).toBeNull();
    expect(() => getDevOnlyHmacSecret()).toThrow(/nativo|KMCERO_BOOTSTRAP_HMAC/);
    expect(() => getDevOnlySigningCertSha256Hex()).toThrow(/nativo|getSigningCertSha256Hex/);
  });

  it('con APP_ENV=development permite DEV_* pero bypass sigue inerte', () => {
    process.env.APP_ENV = 'development';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    process.env.EXPO_PUBLIC_DEV_APP_HMAC = 'secreto-dev';
    process.env.EXPO_PUBLIC_DEV_CERT_SHA256 = 'cd'.repeat(32);
    process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN = 'bypass-token';
    delete process.env.EXPO_PUBLIC_DISPATCHER_BYPASS_TOKEN;

    expect(isProductionAppEnv()).toBe(false);
    expect(allowDevSecurityFallbacks()).toBe(true);
    // TODO: no usar por ahora — ENABLE_ATTEST_BYPASS = false; .env no activa bypass.
    expect(ENABLE_ATTEST_BYPASS).toBe(false);
    expect(getDevAttestBypassToken()).toBeNull();
    expect(getDevOnlyHmacSecret()).toBe('secreto-dev');
    expect(getDevOnlySigningCertSha256Hex()).toBe('cd'.repeat(32));
  });

  it('bypass siempre null aunque haya DISPATCHER/DEV tokens en development', () => {
    process.env.APP_ENV = 'development';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    process.env.EXPO_PUBLIC_DISPATCHER_BYPASS_TOKEN = 'dispatcher-token';
    process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN = 'legacy-token';
    expect(ENABLE_ATTEST_BYPASS).toBe(false);
    expect(getDevAttestBypassToken()).toBeNull();
  });

  it('bypass siempre null aunque APP_ENV≠production y sin tokens', () => {
    process.env.APP_ENV = 'preview';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    delete process.env.EXPO_PUBLIC_DISPATCHER_BYPASS_TOKEN;
    delete process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN;
    expect(getDevAttestBypassToken()).toBeNull();
  });

  it('EXPO_PUBLIC_APP_ENV (el único que llega al bundle) tiene prioridad sobre APP_ENV', () => {
    process.env.EXPO_PUBLIC_APP_ENV = 'preview';
    process.env.APP_ENV = 'production';
    expect(getAppEnv()).toBe('preview');
    process.env.EXPO_PUBLIC_APP_ENV = 'production';
    process.env.APP_ENV = 'development';
    expect(isProductionAppEnv()).toBe(true);
  });

  it('EXPO_PUBLIC_APP_ENV vacío cae a production si no hay APP_ENV', () => {
    process.env.EXPO_PUBLIC_APP_ENV = '  ';
    delete process.env.APP_ENV;
    expect(getAppEnv()).toBe('production');
  });

  it('por defecto trata el entorno como production', () => {
    delete process.env.APP_ENV;
    delete process.env.EXPO_PUBLIC_APP_ENV;
    expect(getAppEnv()).toBe('production');
    expect(isProductionAppEnv()).toBe(true);
  });
});
