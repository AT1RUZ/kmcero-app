import {
  resolvePushRegistrationUiState,
  type PushRegistrationSnapshot,
} from './pushRegistration';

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
});
