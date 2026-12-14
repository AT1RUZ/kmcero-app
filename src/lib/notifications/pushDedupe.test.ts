import {
  PUSH_DEDUPE_WINDOW_MS,
  markPushShown,
  pushNotificationKey,
  resetPushDedupe,
  wasPushShownRecently,
} from './pushDedupe';

describe('pushNotificationKey', () => {
  it('prioriza el id de la notificación', () => {
    expect(pushNotificationKey({ id: 'n-1', title: 'A', body: 'B' })).toBe('id:n-1');
    expect(pushNotificationKey({ notificationId: 'n-2' })).toBe('id:n-2');
  });

  it('cae al título y cuerpo cuando no hay id', () => {
    expect(pushNotificationKey({ title: 'Pedido listo', body: 'Retira tu pedido' })).toBe(
      'txt:Pedido listo|Retira tu pedido',
    );
    expect(
      pushNotificationKey({ title: 'Pedido listo', message: 'Retira tu pedido' }),
    ).toBe(pushNotificationKey({ title: 'Pedido listo', body: 'Retira tu pedido' }));
  });

  it('devuelve null sin datos útiles', () => {
    expect(pushNotificationKey({})).toBeNull();
    expect(pushNotificationKey({ title: '   ', body: '' })).toBeNull();
  });
});

describe('dedupe de banners', () => {
  beforeEach(() => resetPushDedupe());

  it('detecta una notificación mostrada dentro de la ventana', () => {
    markPushShown('id:n-1', 1_000);
    expect(wasPushShownRecently('id:n-1', 1_000 + PUSH_DEDUPE_WINDOW_MS - 1)).toBe(true);
  });

  it('deja de detectarla fuera de la ventana', () => {
    markPushShown('id:n-1', 1_000);
    expect(wasPushShownRecently('id:n-1', 1_000 + PUSH_DEDUPE_WINDOW_MS + 1)).toBe(false);
  });

  it('ignora claves nulas', () => {
    markPushShown(null);
    expect(wasPushShownRecently(null)).toBe(false);
  });
});
