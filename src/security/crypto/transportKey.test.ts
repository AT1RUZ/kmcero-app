/**
 * Uses jest-expo default ReactNativeEnvironment (extends NodeEnvironment).
 */

import {
  GUIDE_OPAQUE_WRAP_SALT_DEFAULT,
  getLegacyAliasTransportKey,
  getOpaqueWrapSalt,
  getTransportBootstrapKey,
  hasOpaqueWrapSaltFromEnv,
  hasTransportBootstrapKeyFromEnv,
} from './transportKey';

describe('transportKey env + fallbacks', () => {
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
      'EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY',
      'EXPO_PUBLIC_OPAQUE_WRAP_SALT',
    ]);
  });

  afterEach(() => {
    restore();
  });

  it('usa EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY cuando está presente', () => {
    process.env.APP_ENV = 'production';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY = 'bootstrap-from-env';
    expect(hasTransportBootstrapKeyFromEnv()).toBe(true);
    expect(getTransportBootstrapKey()).toBe('bootstrap-from-env');
  });

  it('en production sin env lanza error claro', () => {
    process.env.APP_ENV = 'production';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    delete process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY;
    expect(hasTransportBootstrapKeyFromEnv()).toBe(false);
    expect(() => getTransportBootstrapKey()).toThrow(/EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY/);
  });

  it('en development sin env cae a la clave legacy ofuscada', () => {
    process.env.APP_ENV = 'development';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    delete process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY;
    expect(getTransportBootstrapKey()).toBe(getLegacyAliasTransportKey());
  });

  it('sal w2: env gana; en development cae al default de guía', () => {
    process.env.APP_ENV = 'development';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    process.env.EXPO_PUBLIC_OPAQUE_WRAP_SALT = 'salt-from-env';
    expect(getOpaqueWrapSalt()).toBe('salt-from-env');
    delete process.env.EXPO_PUBLIC_OPAQUE_WRAP_SALT;
    expect(getOpaqueWrapSalt()).toBe(GUIDE_OPAQUE_WRAP_SALT_DEFAULT);
  });

  it('sal w2: en production sin env lanza error claro', () => {
    process.env.APP_ENV = 'production';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    delete process.env.EXPO_PUBLIC_OPAQUE_WRAP_SALT;
    expect(hasOpaqueWrapSaltFromEnv()).toBe(false);
    expect(() => getOpaqueWrapSalt()).toThrow(/EXPO_PUBLIC_OPAQUE_WRAP_SALT/);
  });

  it('hasOpaqueWrapSaltFromEnv solo reporta presencia', () => {
    process.env.EXPO_PUBLIC_OPAQUE_WRAP_SALT = 'salt-from-env';
    expect(hasOpaqueWrapSaltFromEnv()).toBe(true);
    delete process.env.EXPO_PUBLIC_OPAQUE_WRAP_SALT;
    expect(hasOpaqueWrapSaltFromEnv()).toBe(false);
  });
});
