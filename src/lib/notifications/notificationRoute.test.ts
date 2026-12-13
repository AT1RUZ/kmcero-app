import { resolveNotificationDataToRoute } from './notificationRoute';

describe('resolveNotificationDataToRoute', () => {
  it('abre pedidos con orderId en data anidado', () => {
    expect(
      resolveNotificationDataToRoute({
        type: 'PAYMENT_RECEIVED',
        data: { orderId: 'ord_1', orderNumber: '1042' },
      }),
    ).toEqual({ screen: 'pedidos', params: { orderId: 'ord_1', highlightOrderNumber: '1042' } });
  });

  it('acepta orderId / orderNumber en el nivel raíz', () => {
    expect(resolveNotificationDataToRoute({ orderId: 'abc', orderNumber: 'KM-9' })).toEqual({
      screen: 'pedidos',
      params: { orderId: 'abc', highlightOrderNumber: 'KM-9' },
    });
  });

  it('abre pedidos solo con orderNumber', () => {
    expect(resolveNotificationDataToRoute({ data: { orderNumber: '55' } })).toEqual({
      screen: 'pedidos',
      params: { highlightOrderNumber: '55' },
    });
  });

  it('parsea link a producto', () => {
    expect(
      resolveNotificationDataToRoute({
        data: { link: 'https://www.kmcero.cu/product/prod_99' },
      }),
    ).toEqual({ screen: 'shop', params: { productId: 'prod_99' } });
  });

  it('abre inbox de notificaciones si el link apunta a notifications', () => {
    expect(
      resolveNotificationDataToRoute({
        data: { link: '/dashboard/buyer/notifications' },
      }),
    ).toEqual({ screen: 'cuenta', params: { section: 'notifications' } });
  });

  it('devuelve null si no hay señal de navegación', () => {
    expect(resolveNotificationDataToRoute({ title: 'Hola', message: 'Sin data' })).toBeNull();
    expect(resolveNotificationDataToRoute({})).toBeNull();
  });
});
