/**
 * @jest-environment node
 */

import {
  allowDevSecurityFallbacks,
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
    ]);
  });

  afterEach(() => {
    restore();
  });

  it('con APP_ENV=production bloquea EXPO_PUBLIC_DEV_* y bypass', () => {
    process.env.APP_ENV = 'production';
    process.env.EXPO_PUBLIC_DEV_APP_HMAC = 'secreto-dev';
    process.env.EXPO_PUBLIC_DEV_CERT_SHA256 = 'ab'.repeat(32);
    process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN = 'bypass-token';

    expect(isProductionAppEnv()).toBe(true);
    expect(allowDevSecurityFallbacks()).toBe(false);
    expect(getDevAttestBypassToken()).toBeNull();
    expect(() => getDevOnlyHmacSecret()).toThrow(/nativo|KMCERO_BOOTSTRAP_HMAC/);
    expect(() => getDevOnlySigningCertSha256Hex()).toThrow(/nativo|getSigningCertSha256Hex/);
  });

  it('con APP_ENV=development permite DEV_* y bypass', () => {
    process.env.APP_ENV = 'development';
    process.env.EXPO_PUBLIC_DEV_APP_HMAC = 'secreto-dev';
    process.env.EXPO_PUBLIC_DEV_CERT_SHA256 = 'cd'.repeat(32);
    process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN = 'bypass-token';

    expect(isProductionAppEnv()).toBe(false);
    expect(allowDevSecurityFallbacks()).toBe(true);
    expect(getDevAttestBypassToken()).toBe('bypass-token');
    expect(getDevOnlyHmacSecret()).toBe('secreto-dev');
    expect(getDevOnlySigningCertSha256Hex()).toBe('cd'.repeat(32));
  });

  it('por defecto trata el entorno como production', () => {
    delete process.env.APP_ENV;
    delete process.env.EXPO_PUBLIC_APP_ENV;
    expect(getAppEnv()).toBe('production');
    expect(isProductionAppEnv()).toBe(true);
  });
});
