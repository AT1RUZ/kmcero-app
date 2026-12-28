import {
  ALERTS_CHANNEL_ID,
  DEFAULT_CHANNEL_ID,
  NOTIFICATION_THREAD_IDENTIFIER,
  resolveNotificationIdentifier,
} from './pushChannels';

describe('pushChannels ids', () => {
  it('exporta ids estables para Android', () => {
    expect(DEFAULT_CHANNEL_ID).toBe('default');
    expect(ALERTS_CHANNEL_ID).toBe('kmcero-alerts');
    expect(NOTIFICATION_THREAD_IDENTIFIER).toBe('kmcero');
  });
});

describe('resolveNotificationIdentifier', () => {
  it('prioriza el tag explícito del backend', () => {
    expect(
      resolveNotificationIdentifier({
        tag: 'stock-prod_1',
        productId: 'prod_2',
        type: 'STOCK_AVAILABLE',
      }),
    ).toBe('stock-prod_1');
  });

  it('reconoce STOCK_AVAILABLE por tipo o nombre de evento y arma stock-<id>', () => {
    expect(
      resolveNotificationIdentifier({ type: 'stock available', productId: ' prod_2 ' }),
    ).toBe('stock-prod_2');
    expect(
      resolveNotificationIdentifier({
        type: 'SYSTEM',
        eventName: 'stock.available',
        productId: 'prod_3',
      }),
    ).toBe('stock-prod_3');
  });

  it('no inventa identificador sin productId textual ni fuera de avisos de stock', () => {
    expect(resolveNotificationIdentifier({ type: 'STOCK_AVAILABLE', productId: '' })).toBe(
      undefined,
    );
    expect(resolveNotificationIdentifier({ type: 'STOCK_AVAILABLE', productId: 123 })).toBe(
      undefined,
    );
    expect(resolveNotificationIdentifier({ type: 'ORDER_UPDATED', productId: 'prod_4' })).toBe(
      undefined,
    );
  });
});
