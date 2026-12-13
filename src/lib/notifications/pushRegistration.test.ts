import {
  getPushRegistrationSnapshot,
  registerLocalPushToken,
  resolvePushRegistrationUiState,
  type PushRegistrationSnapshot,
} from './pushRegistration';
import * as Notifications from 'expo-notifications';

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));
jest.mock('../../api/httpClient', () => ({
  apiRequest: jest.fn(async () => ({ ok: true })),
}));
jest.mock('../../security/secureStorage', () => ({
  secureStorage: {
    getInstallationMeta: jest.fn(async () => ({ installationId: 'test-installation' })),
  },
}));
jest.mock('../../telemetry/logger', () => ({ logError: jest.fn() }));
jest.mock('./notificationRoute', () => ({
  consumePendingNotificationRoute: jest.fn(),
  resolveNotificationDataToRoute: jest.fn(),
  setPendingNotificationRoute: jest.fn(),
}));
jest.mock('expo-notifications', () => ({
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[test]' })),
  getDevicePushTokenAsync: jest.fn(async () => ({ data: 'test-fcm-token' })),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
}));

function base(partial: Partial<PushRegistrationSnapshot> = {}): PushRegistrationSnapshot {
  return {
    granted: false,
    backendRegisterEnabled: false,
    backendRegistered: false,
    hasExpoToken: false,
    hasDeviceToken: false,
    pending: false,
    error: false,
    updatedAt: null,
    ...partial,
  };
}

describe('resolvePushRegistrationUiState', () => {
  it('prioriza pending', () => {
    expect(resolvePushRegistrationUiState(base({ pending: true, backendRegistered: true }))).toBe(
      'pending',
    );
  });

  it('muestra flag_off cuando el registro remoto está desactivado', () => {
    expect(resolvePushRegistrationUiState(base({ granted: true }))).toBe('flag_off');
  });

  it('muestra permission_denied sin permiso y flag on', () => {
    expect(
      resolvePushRegistrationUiState(
        base({ backendRegisterEnabled: true, granted: false, updatedAt: 1 }),
      ),
    ).toBe('permission_denied');
  });

  it('muestra registered cuando el backend confirmó', () => {
    expect(
      resolvePushRegistrationUiState(
        base({
          backendRegisterEnabled: true,
          granted: true,
          backendRegistered: true,
          hasExpoToken: true,
          updatedAt: 1,
        }),
      ),
    ).toBe('registered');
  });

  it('muestra local_only con token local y sin confirmación de servidor (p. ej. 404)', () => {
    expect(
      resolvePushRegistrationUiState(
        base({
          backendRegisterEnabled: true,
          granted: true,
          hasExpoToken: true,
          backendRegistered: false,
          updatedAt: 1,
        }),
      ),
    ).toBe('local_only');
  });

  it('muestra error ante fallo inesperado sin registro', () => {
    expect(
      resolvePushRegistrationUiState(
        base({
          backendRegisterEnabled: true,
          error: true,
          updatedAt: 1,
        }),
      ),
    ).toBe('error');
  });

  it('no anuncia token local solo porque hubo un intento anterior', () => {
    expect(
      resolvePushRegistrationUiState(
        base({ backendRegisterEnabled: true, granted: true, updatedAt: 1 }),
      ),
    ).toBe('idle');
  });
});

describe('estado del último intento de registro', () => {
  it('deja de anunciar registrado si un nuevo intento no obtiene token', async () => {
    const previousFlag = process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER;
    process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER = 'true';
    try {
      await registerLocalPushToken();
      expect(getPushRegistrationSnapshot()).toMatchObject({
        backendRegistered: true,
        hasDeviceToken: true,
      });

      jest.mocked(Notifications.getExpoPushTokenAsync).mockRejectedValueOnce(new Error('offline'));
      await registerLocalPushToken();
      const result = getPushRegistrationSnapshot();
      expect(result).toMatchObject({
        backendRegistered: false,
        hasExpoToken: false,
        // El token nativo se obtiene antes del Expo: sigue disponible aunque falle el registro.
        hasDeviceToken: true,
        error: true,
        pending: false,
      });
      expect(resolvePushRegistrationUiState(result)).toBe('error');
    } finally {
      if (previousFlag === undefined) delete process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER;
      else process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER = previousFlag;
    }
  });

  it('con el flag apagado igual obtiene el token nativo del teléfono', async () => {
    const previousFlag = process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER;
    delete process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER;
    try {
      const result = await registerLocalPushToken();
      expect(result).toMatchObject({
        token: null,
        deviceToken: 'test-fcm-token',
        backendRegisterEnabled: false,
      });
      const snapshot = getPushRegistrationSnapshot();
      expect(snapshot.hasDeviceToken).toBe(true);
      expect(resolvePushRegistrationUiState(snapshot)).toBe('flag_off');
    } finally {
      if (previousFlag !== undefined) {
        process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER = previousFlag;
      }
    }
  });
});
