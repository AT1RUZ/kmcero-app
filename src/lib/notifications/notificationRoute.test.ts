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

  it('abre la pantalla de actualización con kind app-update', () => {
    expect(
      resolveNotificationDataToRoute({
        type: 'SYSTEM',
        data: { kind: 'app-update', latestVersionCode: 49 },
      }),
    ).toEqual({ screen: 'cuenta', params: { section: 'updates' } });
  });

  it('reconoce el link /productos/:id de los avisos de stock', () => {
    expect(
      resolveNotificationDataToRoute({
        type: 'STOCK_AVAILABLE',
        productId: 'prod_7',
        data: { productId: 'prod_7', url: '/productos/prod_7' },
      }),
    ).toEqual({ screen: 'shop', params: { productId: 'prod_7' } });
    expect(
      resolveNotificationDataToRoute({
        data: { url: '/productos/prod_8' },
      }),
    ).toEqual({ screen: 'shop', params: { productId: 'prod_8' } });
  });

  it('extrae orderId del link de detalle del pedido', () => {
    expect(
      resolveNotificationDataToRoute({
        type: 'ORDER_UPDATED',
        data: { link: '/dashboard/buyer/orders/ord_9' },
      }),
    ).toEqual({ screen: 'pedidos', params: { orderId: 'ord_9' } });
  });

  it('cae al tipo cuando no hay datos de navegación', () => {
    expect(
      resolveNotificationDataToRoute({ type: 'ORDER_UPDATED', title: 'Pedido' }),
    ).toEqual({ screen: 'pedidos' });
    expect(
      resolveNotificationDataToRoute({ type: 'STOCK_AVAILABLE', title: 'Stock' }),
    ).toEqual({ screen: 'shop' });
    expect(
      resolveNotificationDataToRoute({ type: 'SECURITY_ALERT', title: 'Seguridad' }),
    ).toEqual({ screen: 'cuenta', params: { section: 'notifications' } });
  });
});
