import { Platform } from 'react-native';
import {
  isGoogleAuthFeatureEnabled,
  isGoogleOAuthConfigured,
} from './googleOAuth';

describe('googleOAuth feature gate', () => {
  const original = {
    enable: process.env.EXPO_PUBLIC_ENABLE_GOOGLE_AUTH,
    web: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  };
  const platformOS = Platform.OS;

  afterEach(() => {
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    };
    restore('EXPO_PUBLIC_ENABLE_GOOGLE_AUTH', original.enable);
    restore('EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID', original.web);
    restore('EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID', original.android);
    restore('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID', original.ios);
    Object.defineProperty(Platform, 'OS', { configurable: true, value: platformOS });
  });

  it('está apagado por defecto (flag ausente o false)', () => {
    delete process.env.EXPO_PUBLIC_ENABLE_GOOGLE_AUTH;
    expect(isGoogleAuthFeatureEnabled()).toBe(false);
    expect(isGoogleOAuthConfigured()).toBe(false);

    process.env.EXPO_PUBLIC_ENABLE_GOOGLE_AUTH = 'false';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web.apps.googleusercontent.com';
    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID = 'android.apps.googleusercontent.com';
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    expect(isGoogleAuthFeatureEnabled()).toBe(false);
    expect(isGoogleOAuthConfigured()).toBe(false);
  });

  it('con flag true exige web + Client ID de plataforma', () => {
    process.env.EXPO_PUBLIC_ENABLE_GOOGLE_AUTH = 'true';
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID = 'web.apps.googleusercontent.com';
    delete process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID;
    Object.defineProperty(Platform, 'OS', { configurable: true, value: 'android' });
    expect(isGoogleAuthFeatureEnabled()).toBe(true);
    expect(isGoogleOAuthConfigured()).toBe(false);

    process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID = 'android.apps.googleusercontent.com';
    expect(isGoogleOAuthConfigured()).toBe(true);
  });
});
