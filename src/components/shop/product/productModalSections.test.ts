import type { CatalogProduct } from '../../../api/shop';
import {
  PRODUCT_MODAL_GAPS,
  productModalSections,
  uniqueDeliveryOptions,
} from './productModalSections';
import { clampProductQty, productQtyBounds, stepProductQty } from './productModalQty';

function baseProduct(over: Partial<CatalogProduct> = {}): CatalogProduct {
  return {
    id: 'p1',
    code: 'C1',
    title: 'Test',
    price: 10,
    images: [],
    stockAvailabilityTier: 'AVAILABLE',
    isInStock: true,
    highDemandReservationQueue: false,
    dailyMinQuantityPerUser: null,
    dailyMaxQuantityPerUser: null,
    deliveryOptions: [],
    ...over,
  };
}

describe('productModalSections (C12)', () => {
  it('activa galería multi, delivery y límites solo con datos', () => {
    expect(productModalSections(baseProduct())).toEqual({
      multiImageGallery: false,
      deliveryOptions: false,
      ratingSummary: false,
      dailyLimitsFromProduct: false,
      highDemandQueue: false,
    });

    expect(
      productModalSections(
        baseProduct({
          images: ['a.webp', 'b.webp'],
          deliveryOptions: ['PICKUP', 'DELIVERY'],
          rating: 4.5,
          dailyMinQuantityPerUser: 2,
          dailyMaxQuantityPerUser: 5,
          highDemandReservationQueue: true,
        }),
      ),
    ).toEqual({
      multiImageGallery: true,
      deliveryOptions: true,
      ratingSummary: true,
      dailyLimitsFromProduct: true,
      highDemandQueue: true,
    });
  });

  it('documenta gaps sin inventar APIs', () => {
    expect(PRODUCT_MODAL_GAPS.reviewsTab).toBe('out_of_plan');
    expect(PRODUCT_MODAL_GAPS.lotteryPanel).toBe('no_documented_buyer_api');
    expect(PRODUCT_MODAL_GAPS.dailyUsageQuery).toBe('selection_undocumented');
    expect(PRODUCT_MODAL_GAPS.fractionalQty).toBe('not_in_app_catalog_selection');
    expect(PRODUCT_MODAL_GAPS.ratingFieldsInCatalogQuery).toBe('not_in_app_catalog_selection');
  });

  it('deduplica delivery options válidas', () => {
    expect(uniqueDeliveryOptions(['PICKUP', 'PICKUP', 'DELIVERY'])).toEqual([
      'PICKUP',
      'DELIVERY',
    ]);
  });
});

describe('productModalQty', () => {
  it('respeta min/max diarios enteros', () => {
    expect(productQtyBounds(baseProduct({ dailyMinQuantityPerUser: 3 }))).toEqual({
      minQ: 3,
      maxQ: undefined,
    });
    expect(
      productQtyBounds(
        baseProduct({ dailyMinQuantityPerUser: 2, dailyMaxQuantityPerUser: 4 }),
      ),
    ).toEqual({ minQ: 2, maxQ: 4 });
    expect(clampProductQty(1, 2, 5)).toBe(2);
    expect(clampProductQty(9, 2, 5)).toBe(5);
    expect(stepProductQty(2, 1, 2, 4)).toBe(3);
    expect(stepProductQty(2, -1, 2, 4)).toBe(2);
  });
});
