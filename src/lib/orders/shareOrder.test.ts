import { Share } from 'react-native';
import type { BuyerOrder } from '../../api/orders';

const mockWrite = jest.fn(async () => undefined);
const mockCreate = jest.fn();
const mockFileUri = 'file:///cache/kmcero-pickup-qr-9988.png';

jest.mock('expo-file-system', () => ({
  EncodingType: { UTF8: 'utf8', Base64: 'base64' },
  Paths: { cache: { uri: 'file:///cache' } },
  File: jest.fn().mockImplementation(() => ({
    create: mockCreate,
    write: mockWrite,
    uri: mockFileUri,
  })),
}));

const mockShareAsync = jest.fn(async (_url?: string, _opts?: object) => undefined);
const mockIsAvailableAsync = jest.fn(async () => true);
jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => mockIsAvailableAsync(),
  shareAsync: (url: string, opts?: object) => mockShareAsync(url, opts),
}));

const mockPrintToFileAsync = jest.fn(async (_opts?: object) => ({
  uri: 'file:///cache/order-receipt.pdf',
  numberOfPages: 1,
  base64: undefined,
}));
const mockPrintAsync = jest.fn(async (_opts?: object) => undefined);
jest.mock('expo-print', () => ({
  printToFileAsync: (opts?: object) => mockPrintToFileAsync(opts),
  printAsync: (opts?: object) => mockPrintAsync(opts),
}));

const mockRequestPermissionsAsync = jest.fn(async (_writeOnly?: boolean) => ({ granted: true }));
const mockAssetCreate = jest.fn(async (_uri?: string) => ({ id: 'asset-1' }));
jest.mock('expo-media-library', () => ({
  requestPermissionsAsync: (writeOnly?: boolean) => mockRequestPermissionsAsync(writeOnly),
  Asset: { create: (uri: string) => mockAssetCreate(uri) },
}));

import {
  buildOrderReceiptHtml,
  buildOrderReceiptText,
  collectOrderPickupPins,
  firstOrderPickupPin,
  isOrderPrintAvailable,
  normalizePickupPin,
  orderHasPickupQrData,
  orderPickupQrPayload,
  printOrderReceipt,
  qrSvgToBase64Png,
  savePickupQrImageToGallery,
  sharePickupQrImage,
  stripDataUrlBase64,
  writePickupQrPngToCache,
  type OrderShareLabels,
} from './shareOrder';

const labels: OrderShareLabels = {
  title: 'Receipt',
  status: 'Status',
  payment: 'Payment',
  method: 'Method',
  subtotal: 'Subtotal',
  shippingCost: 'Shipping',
  total: 'Total',
  date: 'Date',
  paidAt: 'Paid',
  cancelledAt: 'Cancelled',
  cancelReason: 'Reason',
  shipping: 'Ship to',
  items: 'Items',
  pickupPin: (pin) => `PIN: ${pin}`,
  itemLine: (qty, price) => `${qty} x ${price}`,
  transfermovil: 'Transfermóvil',
};

function order(partial: Partial<BuyerOrder> = {}): BuyerOrder {
  return {
    id: 'o1',
    orderNumber: 'KM-42',
    status: 'CONFIRMED',
    paymentStatus: 'COMPLETED',
    paymentMethod: 'TRANSFERMOVIL',
    total: 25.5,
    subtotal: 20,
    shippingCost: 5.5,
    createdAt: '2026-12-04T11:00:00Z',
    expiresAt: null,
    paidAt: '2026-12-04T11:05:00Z',
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    cancellationReason: null,
    trackingNumber: null,
    carrier: null,
    shipping: {
      name: 'Ana',
      address: 'Calle 1',
      city: 'La Habana',
      state: 'HAB',
      zip: null,
      country: 'CU',
      phone: '+5350000000',
      identityCard: null,
    },
    tmAwaitingStockReservation: false,
    items: [
      {
        id: 'i1',
        quantity: 2,
        unitPrice: 10,
        deliveryMethod: 'PICKUP',
        pickupPin: '9988',
        pickupPinExpiresAt: null,
        pickupPinExpirationLabel: null,
        productId: 'p1',
        title: 'Aceite',
        image: null,
        sellerName: 'PROGAS',
      },
    ],
    subOrderCount: 0,
    fulfillments: [
      {
        id: 'o1',
        orderNumber: 'KM-42',
        status: 'CONFIRMED',
        trackingNumber: null,
        carrier: null,
      },
    ],
    ...partial,
  };
}

describe('shareOrder', () => {
  beforeEach(() => {
    mockWrite.mockClear();
    mockCreate.mockClear();
    mockShareAsync.mockClear();
    mockIsAvailableAsync.mockReset();
    mockIsAvailableAsync.mockResolvedValue(true);
    mockPrintToFileAsync.mockReset();
    mockPrintToFileAsync.mockResolvedValue({
      uri: 'file:///cache/order-receipt.pdf',
      numberOfPages: 1,
      base64: undefined,
    });
    mockPrintAsync.mockReset();
    mockPrintAsync.mockResolvedValue(undefined);
    mockRequestPermissionsAsync.mockReset();
    mockRequestPermissionsAsync.mockResolvedValue({ granted: true });
    mockAssetCreate.mockReset();
    mockAssetCreate.mockResolvedValue({ id: 'asset-1' });
  });

  it('buildOrderReceiptText incluye número, totales, shipping e ítems', () => {
    const text = buildOrderReceiptText(order(), labels);
    expect(text).toContain('Receipt');
    expect(text).toContain('KM-42');
    expect(text).toContain('Transfermóvil');
    expect(text).toContain('Aceite');
    expect(text).toContain('PIN: 9988');
    expect(text).toContain('Calle 1');
    expect(text).toContain('$25.50');
  });

  it('normalizePickupPin / firstOrderPickupPin leen PIN; QR usa orderNumber', () => {
    expect(normalizePickupPin(' 1234 ')).toBe('1234');
    expect(normalizePickupPin(9988)).toBe('9988');
    expect(normalizePickupPin('')).toBeNull();
    expect(normalizePickupPin(null)).toBeNull();
    expect(firstOrderPickupPin(order())).toBe('9988');
    expect(orderPickupQrPayload(order())).toBe('KM-42');
    expect(orderPickupQrPayload(order({ orderNumber: '  ', id: 'abcdefghij' }))).toBe('CDEFGHIJ');
    expect(orderHasPickupQrData(order({ items: [] }))).toBe(false);
    expect(collectOrderPickupPins(order())).toEqual([
      { pin: '9988', expiresAt: null, label: null },
    ]);
    expect(
      collectOrderPickupPins(
        order({
          items: [
            {
              id: 'i1',
              quantity: 1,
              unitPrice: 1,
              deliveryMethod: null,
              pickupPin: ' 11 ',
              pickupPinExpiresAt: null,
              pickupPinExpirationLabel: 'hoy',
              productId: null,
              title: 'A',
              image: null,
              sellerName: null,
            },
            {
              id: 'i2',
              quantity: 1,
              unitPrice: 1,
              deliveryMethod: null,
              pickupPin: '11',
              pickupPinExpiresAt: null,
              pickupPinExpirationLabel: null,
              productId: null,
              title: 'B',
              image: null,
              sellerName: null,
            },
          ],
        }),
      ),
    ).toEqual([{ pin: '11', expiresAt: null, label: 'hoy' }]);
  });

  it('PICKUP sin PIN igual activa QR; payload = orderNumber (paridad web)', () => {
    const cashPickupNoPin = order({
      status: 'PROCESSING',
      paymentStatus: 'PENDING',
      paymentMethod: 'CASH',
      items: [
        {
          id: 'i1',
          quantity: 1,
          unitPrice: 51,
          deliveryMethod: 'PICKUP',
          pickupPin: null,
          pickupPinExpiresAt: null,
          pickupPinExpirationLabel: null,
          productId: 'p1',
          title: 'Gas',
          image: null,
          sellerName: 'PROGAS',
        },
      ],
    });
    expect(orderHasPickupQrData(cashPickupNoPin)).toBe(true);
    expect(firstOrderPickupPin(cashPickupNoPin)).toBeNull();
    expect(orderPickupQrPayload(cashPickupNoPin)).toBe('KM-42');
    expect(collectOrderPickupPins(cashPickupNoPin)).toEqual([]);
  });

  it('DELIVERED antiguo con PICKUP activa QR aunque haya PIN (gate = método, no PIN)', () => {
    const deliveredMonthAgo = order({
      status: 'DELIVERED',
      createdAt: '2025-11-12T10:00:00Z',
      paidAt: '2025-11-12T10:05:00Z',
      items: [
        {
          id: 'i1',
          quantity: 1,
          unitPrice: 51,
          deliveryMethod: 'PICKUP',
          pickupPin: '3344',
          pickupPinExpiresAt: '2025-11-20T00:00:00Z',
          pickupPinExpirationLabel: null,
          productId: 'p1',
          title: 'Gas',
          image: null,
          sellerName: 'PROGAS',
        },
      ],
    });
    expect(orderHasPickupQrData(deliveredMonthAgo)).toBe(true);
    expect(orderPickupQrPayload(deliveredMonthAgo)).toBe('KM-42');
    expect(collectOrderPickupPins(deliveredMonthAgo)).toEqual([
      { pin: '3344', expiresAt: '2025-11-20T00:00:00Z', label: null },
    ]);
    expect(normalizePickupPin(collectOrderPickupPins(deliveredMonthAgo)[0]?.pin)).toBe('3344');
  });

  it('SHIPPING sin PICKUP no muestra bloque QR aunque haya PIN residual', () => {
    const shippingOnly = order({
      items: [
        {
          id: 'i1',
          quantity: 1,
          unitPrice: 10,
          deliveryMethod: 'SHIPPING',
          pickupPin: '9999',
          pickupPinExpiresAt: null,
          pickupPinExpirationLabel: null,
          productId: 'p1',
          title: 'Envío',
          image: null,
          sellerName: null,
        },
      ],
    });
    expect(orderHasPickupQrData(shippingOnly)).toBe(false);
    expect(firstOrderPickupPin(shippingOnly)).toBe('9999');
  });

  it('buildOrderReceiptHtml incluye marca, meta e ítems escapados', () => {
    const html = buildOrderReceiptHtml(
      order({ items: [{ ...order().items[0]!, title: 'Aceite <esp>' }] }),
      labels,
    );
    expect(html).toContain('KM CERO');
    expect(html).toContain('Receipt');
    expect(html).toContain('KM-42');
    expect(html).toContain('Aceite &lt;esp&gt;');
    expect(html).toContain('<table class="items">');
  });

  it('print nativo genera PDF y lo comparte (expo-print + sharing)', async () => {
    expect(isOrderPrintAvailable()).toBe(true);
    const result = await printOrderReceipt(order(), labels);
    expect(result).toEqual({ ok: true, via: 'pdf' });
    expect(mockPrintToFileAsync).toHaveBeenCalledWith(
      expect.objectContaining({ html: expect.stringContaining('KM CERO') }),
    );
    expect(mockShareAsync).toHaveBeenCalledWith(
      'file:///cache/order-receipt.pdf',
      expect.objectContaining({ mimeType: 'application/pdf' }),
    );
  });

  it('print cae a Share de texto si PDF falla', async () => {
    mockPrintToFileAsync.mockRejectedValueOnce(new Error('print failed'));
    const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
      activityType: undefined,
    });
    const result = await printOrderReceipt(order(), labels);
    expect(result).toEqual({ ok: true, via: 'share' });
    expect(shareSpy).toHaveBeenCalled();
    shareSpy.mockRestore();
  });

  it('stripDataUrlBase64 quita prefijo data URL', () => {
    expect(stripDataUrlBase64('data:image/png;base64,AAA')).toBe('AAA');
    expect(stripDataUrlBase64('BBB')).toBe('BBB');
  });

  it('qrSvgToBase64Png lee toDataURL del ref', async () => {
    const svg = {
      toDataURL: (cb: (data: string) => void) => cb('data:image/png;base64,QQQ'),
    };
    await expect(qrSvgToBase64Png(svg)).resolves.toBe('QQQ');
    await expect(qrSvgToBase64Png(null)).rejects.toThrow(/unavailable/i);
  });

  it('sharePickupQrImage escribe PNG y abre expo-sharing', async () => {
    mockIsAvailableAsync.mockResolvedValueOnce(true);
    mockShareAsync.mockResolvedValueOnce(undefined);
    const result = await sharePickupQrImage({ base64Png: 'AAA', orderNumber: 'KM-42' });
    expect(result).toEqual({ ok: true, dismissed: false });
    expect(mockCreate).toHaveBeenCalled();
    expect(mockWrite).toHaveBeenCalled();
    expect(mockShareAsync).toHaveBeenCalledWith(
      mockFileUri,
      expect.objectContaining({ mimeType: 'image/png' }),
    );
  });

  it('savePickupQrImageToGallery pide permiso y crea Asset', async () => {
    mockRequestPermissionsAsync.mockResolvedValueOnce({ granted: true });
    mockAssetCreate.mockResolvedValueOnce({ id: 'a1' });
    const result = await savePickupQrImageToGallery({ base64Png: 'AAA', orderNumber: 'KM-42' });
    expect(result).toEqual({ ok: true });
    expect(mockRequestPermissionsAsync).toHaveBeenCalledWith(true);
    expect(mockAssetCreate).toHaveBeenCalledWith(mockFileUri);
  });

  it('savePickupQrImageToGallery falla sin permiso', async () => {
    mockRequestPermissionsAsync.mockResolvedValueOnce({ granted: false });
    const result = await savePickupQrImageToGallery({ base64Png: 'AAA', orderNumber: 'KM-42' });
    expect(result).toEqual({ ok: false, reason: 'permission_denied' });
    expect(mockAssetCreate).not.toHaveBeenCalled();
  });

  it('writePickupQrPngToCache retorna uri local', async () => {
    const uri = await writePickupQrPngToCache('ZZZ', 'KM-42');
    expect(uri).toBe(mockFileUri);
    expect(mockWrite).toHaveBeenCalledWith('ZZZ', { encoding: 'base64' });
  });
});
