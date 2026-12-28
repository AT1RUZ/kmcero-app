import {
  attachPushHandlers,
  dismissPresentedNotifications,
  getPushRegistrationSnapshot,
  registerLocalPushToken,
  resolvePushRegistrationUiState,
  type PushRegistrationSnapshot,
} from './pushRegistration';
import {
  resolveNotificationDataToRoute,
  setPendingNotificationRoute,
} from './notificationRoute';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { apiRequest } from '../../api/httpClient';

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
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  setBadgeCountAsync: jest.fn(async () => undefined),
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponseAsync: jest.fn(async () => null),
}));

function base(partial: Partial<PushRegistrationSnapshot> = {}): PushRegistrationSnapshot {
  return {
    granted: false,
    backendRegisterEnabled: false,
    backendRegistered: false,
    hasExpoToken: false,
    hasDeviceToken: false,
    registeredProvider: null,
    lastError: null,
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
  const previousFlag = process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER;

  beforeEach(() => {
    jest.mocked(apiRequest).mockClear();
  });

  afterEach(() => {
    (Platform as unknown as { OS: string }).OS = 'android';
  });

  function withFlagOn(): void {
    process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER = 'true';
  }

  function restoreFlag(): void {
    if (previousFlag === undefined) delete process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER;
    else process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER = previousFlag;
  }

  it('en Android registra el token FCM nativo (sin llamar a exp.host)', async () => {
    withFlagOn();
    try {
      const result = await registerLocalPushToken();
      expect(result).toMatchObject({
        token: 'test-fcm-token',
        deviceToken: 'test-fcm-token',
        backendRegistered: true,
        registeredProvider: 'FCM',
      });
      expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
      const body = JSON.parse(
        jest.mocked(apiRequest).mock.calls[0][0].body as string,
      ) as { provider: string; pushToken: string; platform: string };
      expect(body).toMatchObject({
        provider: 'FCM',
        pushToken: 'test-fcm-token',
        platform: 'android',
      });
      expect(getPushRegistrationSnapshot()).toMatchObject({
        backendRegistered: true,
        granted: true,
        hasDeviceToken: true,
        registeredProvider: 'FCM',
        lastError: null,
      });
      expect(resolvePushRegistrationUiState(getPushRegistrationSnapshot())).toBe('registered');
    } finally {
      restoreFlag();
    }
  });

  it('en Android sin token FCM no registra y guarda el motivo', async () => {
    withFlagOn();
    try {
      jest.mocked(Notifications.getDevicePushTokenAsync).mockRejectedValueOnce(new Error('sin GMS'));
      const result = await registerLocalPushToken();
      expect(result.registeredProvider).toBeNull();
      expect(result.backendRegistered).toBe(false);
      expect(jest.mocked(apiRequest)).not.toHaveBeenCalled();
      const snapshot = getPushRegistrationSnapshot();
      expect(snapshot).toMatchObject({
        backendRegistered: false,
        hasDeviceToken: false,
        registeredProvider: null,
      });
      expect(snapshot.lastError).toContain('FCM');
      expect(resolvePushRegistrationUiState(snapshot)).toBe('idle');
    } finally {
      restoreFlag();
    }
  });

  it('en iOS registra el token Expo', async () => {
    withFlagOn();
    try {
      (Platform as unknown as { OS: string }).OS = 'ios';
      const result = await registerLocalPushToken();
      expect(result).toMatchObject({
        token: 'ExponentPushToken[test]',
        backendRegistered: true,
        registeredProvider: 'EXPO',
      });
      const body = JSON.parse(
        jest.mocked(apiRequest).mock.calls[0][0].body as string,
      ) as { provider: string; platform: string };
      expect(body).toMatchObject({ provider: 'EXPO', platform: 'ios' });
    } finally {
      restoreFlag();
    }
  });

  it('si el servidor no confirma el registro queda en local_only', async () => {
    withFlagOn();
    try {
      jest.mocked(apiRequest).mockResolvedValueOnce({ ok: false } as never);
      const result = await registerLocalPushToken();
      expect(result.backendRegistered).toBe(false);
      expect(result.registeredProvider).toBeNull();
      const snapshot = getPushRegistrationSnapshot();
      expect(snapshot).toMatchObject({
        backendRegistered: false,
        hasDeviceToken: true,
        registeredProvider: null,
        error: false,
      });
      expect(resolvePushRegistrationUiState(snapshot)).toBe('local_only');
    } finally {
      restoreFlag();
    }
  });

  it('dos llamadas concurrentes comparten una sola petición al backend', async () => {
    withFlagOn();
    try {
      jest.mocked(apiRequest).mockClear();
      const [first, second] = await Promise.all([
        registerLocalPushToken(),
        registerLocalPushToken(),
      ]);
      expect(apiRequest).toHaveBeenCalledTimes(1);
      expect(first).toBe(second);
    } finally {
      restoreFlag();
    }
  });

  it('con el flag apagado igual obtiene el token nativo del teléfono', async () => {
    process.env.EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER = 'false';
    try {
      const result = await registerLocalPushToken();
      expect(result).toMatchObject({
        token: null,
        deviceToken: 'test-fcm-token',
        backendRegisterEnabled: false,
        registeredProvider: null,
      });
      const snapshot = getPushRegistrationSnapshot();
      expect(snapshot.hasDeviceToken).toBe(true);
      expect(resolvePushRegistrationUiState(snapshot)).toBe('flag_off');
    } finally {
      restoreFlag();
    }
  });
});

describe('dismissPresentedNotifications', () => {
  it('limpia las notificaciones presentadas y deja el badge en 0', async () => {
    (Platform as unknown as { OS: string }).OS = 'android';
    jest.mocked(Notifications.dismissAllNotificationsAsync).mockClear();
    jest.mocked(Notifications.setBadgeCountAsync).mockClear();
    await dismissPresentedNotifications();
    expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.setBadgeCountAsync).toHaveBeenCalledWith(0);
  });

  it('no lanza si el nativo falla', async () => {
    (Platform as unknown as { OS: string }).OS = 'android';
    jest
      .mocked(Notifications.dismissAllNotificationsAsync)
      .mockRejectedValueOnce(new Error('nat') as never);
    jest
      .mocked(Notifications.setBadgeCountAsync)
      .mockRejectedValueOnce(new Error('nat') as never);
    await expect(dismissPresentedNotifications()).resolves.toBeUndefined();
  });

  it('en web no llama al nativo', async () => {
    (Platform as unknown as { OS: string }).OS = 'web';
    jest.mocked(Notifications.dismissAllNotificationsAsync).mockClear();
    await dismissPresentedNotifications();
    expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled();
  });

  it('al tocar una notificación limpia la bandeja del sistema y encola la ruta', async () => {
    (Platform as unknown as { OS: string }).OS = 'android';
    jest.mocked(Notifications.dismissAllNotificationsAsync).mockClear();
    jest.mocked(Notifications.setBadgeCountAsync).mockClear();
    jest.mocked(setPendingNotificationRoute).mockClear();
    const route = { screen: 'shop' as const, params: { productId: 'prod_1' } };
    jest.mocked(resolveNotificationDataToRoute).mockReturnValueOnce(route);
    let onResponse: ((response: unknown) => void) | null = null;
    jest
      .mocked(Notifications.addNotificationResponseReceivedListener)
      .mockImplementationOnce((listener) => {
        onResponse = listener as unknown as (response: unknown) => void;
        return { remove: jest.fn() };
      });

    const detach = attachPushHandlers();
    expect(onResponse).not.toBeNull();
    onResponse!({
      notification: { request: { content: { data: { productId: 'prod_1' } } } },
    });
    await Promise.resolve();

    expect(Notifications.dismissAllNotificationsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.setBadgeCountAsync).toHaveBeenCalledWith(0);
    expect(setPendingNotificationRoute).toHaveBeenCalledWith(route);
    detach();
  });
});
