import {
  notifPermissionStatusLabelKey,
  shouldOpenSystemSettings,
  type NotifPermissionSnapshot,
} from './notificationPermission';

describe('shouldOpenSystemSettings', () => {
  it('abre ajustes solo si está denegado y ya no se puede pedir', () => {
    expect(
      shouldOpenSystemSettings({ status: 'denied', canAskAgain: false }),
    ).toBe(true);
  });

  it('no abre ajustes si aún se puede pedir el permiso', () => {
    const cases: NotifPermissionSnapshot[] = [
      { status: 'undetermined', canAskAgain: true },
      { status: 'denied', canAskAgain: true },
      { status: 'granted', canAskAgain: true },
      { status: 'unavailable', canAskAgain: false },
    ];
    for (const snap of cases) {
      expect(shouldOpenSystemSettings(snap)).toBe(false);
    }
  });
});

describe('notifPermissionStatusLabelKey', () => {
  it('mapea estados a claves i18n', () => {
    expect(notifPermissionStatusLabelKey('granted')).toBe('notif_permission_status_granted');
    expect(notifPermissionStatusLabelKey('denied')).toBe('notif_permission_status_denied');
    expect(notifPermissionStatusLabelKey('undetermined')).toBe(
      'notif_permission_status_undetermined',
    );
    expect(notifPermissionStatusLabelKey('unavailable')).toBe(
      'notif_permission_status_unavailable',
    );
  });
});
