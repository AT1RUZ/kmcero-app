import { normalizeCatalogProduct } from './shop';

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
});
