import {
  flattenProductPages,
  getProductsNextOffset,
  PRODUCTS_PAGE_SIZE,
  type ShopProductsPageLike,
} from './shopProductsPaging';

function page(
  partial: Partial<ShopProductsPageLike> & { products?: ShopProductsPageLike['products'] },
): ShopProductsPageLike {
  return {
    products: partial.products ?? [],
    total: partial.total ?? 0,
    hasNextPage: partial.hasNextPage ?? false,
  };
}

describe('P5 / C15 infinite scroll products', () => {
  it('PRODUCTS_PAGE_SIZE está en el rango 7–10', () => {
    expect(PRODUCTS_PAGE_SIZE).toBeGreaterThanOrEqual(7);
    expect(PRODUCTS_PAGE_SIZE).toBeLessThanOrEqual(10);
  });

  it('getProductsNextOffset avanza por pageSize si hasNextPage', () => {
    expect(getProductsNextOffset({ hasNextPage: true }, 0)).toBe(PRODUCTS_PAGE_SIZE);
    expect(getProductsNextOffset({ hasNextPage: true }, PRODUCTS_PAGE_SIZE)).toBe(
      PRODUCTS_PAGE_SIZE * 2,
    );
    expect(getProductsNextOffset({ hasNextPage: false }, PRODUCTS_PAGE_SIZE)).toBeUndefined();
  });

  it('flattenProductPages concatena y usa total de la primera página', () => {
    const flat = flattenProductPages([
      page({
        total: 50,
        hasNextPage: true,
        products: [
          {
            id: 'a',
            code: 'a',
            title: 'A',
            price: 1,
            images: [],
            stockAvailabilityTier: 'AVAILABLE',
            isInStock: true,
            highDemandReservationQueue: false,
            dailyMinQuantityPerUser: null,
            dailyMaxQuantityPerUser: null,
            deliveryOptions: [],
            paymentMethods: [],
          },
        ],
      }),
      page({
        total: 50,
        hasNextPage: false,
        products: [
          {
            id: 'b',
            code: 'b',
            title: 'B',
            price: 2,
            images: [],
            stockAvailabilityTier: 'AVAILABLE',
            isInStock: true,
            highDemandReservationQueue: false,
            dailyMinQuantityPerUser: null,
            dailyMaxQuantityPerUser: null,
            deliveryOptions: [],
            paymentMethods: [],
          },
        ],
      }),
    ]);

    expect(flat.products.map((p) => p.id)).toEqual(['a', 'b']);
    expect(flat.total).toBe(50);
  });
});
