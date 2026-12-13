import { normalizeCatalogProduct, paymentMethodsFromSellerFlags } from './shop';

describe('normalizeCatalogProduct (P6 catálogo)', () => {
  it('mapea seller.name a brand (filtro brands GraphQL)', () => {
    const product = normalizeCatalogProduct({
      id: 'p1',
      code: 'SKU-1',
      title: 'Café',
      price: 12.5,
      images: ['/api/media/products/a.jpg'],
      stockAvailabilityTier: 'AVAILABLE',
      isInStock: true,
      highDemandReservationQueue: false,
      dailyMinQuantityPerUser: null,
      dailyMaxQuantityPerUser: null,
      deliveryOptions: ['DELIVERY'],
      seller: { name: 'Finca Norte' },
    });

    expect(product?.brand).toBe('Finca Norte');
    expect(product?.paymentMethods).toEqual([]);
  });

  it('prefiera brand explícito sobre seller.name', () => {
    const product = normalizeCatalogProduct({
      id: 'p2',
      code: 'SKU-2',
      title: 'Té',
      price: 8,
      images: [],
      stockAvailabilityTier: 'LOW',
      isInStock: true,
      highDemandReservationQueue: false,
      brand: 'Marca X',
      seller: { name: 'Otro Seller' },
    });

    expect(product?.brand).toBe('Marca X');
  });

  it('deriva paymentMethods desde flags del seller', () => {
    const product = normalizeCatalogProduct({
      id: 'p3',
      code: 'SKU-3',
      title: 'Aceite',
      price: 5,
      images: [],
      stockAvailabilityTier: 'AVAILABLE',
      isInStock: true,
      highDemandReservationQueue: false,
      seller: {
        name: 'PROGAS',
        acceptsEfectivo: true,
        acceptsZelle: false,
        acceptsPayAtPickup: true,
        acceptsTransfermovilPayment: true,
        acceptsLaberintoPayment: false,
      },
    });

    expect(product?.paymentMethods).toEqual(['efectivo', 'cash', 'transfermovil']);
  });

  it('mapea averageRating/reviewCount y SHIPPING→DELIVERY', () => {
    const product = normalizeCatalogProduct({
      id: 'p4',
      code: 'SKU-4',
      title: 'Gas',
      price: 20,
      images: [],
      stockAvailabilityTier: 'OUT',
      isInStock: false,
      highDemandReservationQueue: false,
      deliveryOptions: ['PICKUP', 'SHIPPING'],
      averageRating: 4.2,
      reviewCount: 7,
    });
    expect(product?.deliveryOptions).toEqual(['PICKUP', 'DELIVERY']);
    expect(product?.rating).toBe(4.2);
    expect(product?.reviewCount).toBe(7);
  });
});

describe('paymentMethodsFromSellerFlags', () => {
  it('ordena como checkout y ignora flags falsos/ausentes', () => {
    expect(
      paymentMethodsFromSellerFlags({
        acceptsLaberintoPayment: true,
        acceptsEfectivo: true,
        acceptsTransfermovilPayment: true,
      }),
    ).toEqual(['efectivo', 'transfermovil', 'laberinto']);
    expect(paymentMethodsFromSellerFlags(null)).toEqual([]);
  });
});
