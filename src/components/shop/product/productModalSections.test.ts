import type { CatalogProduct } from '../../../api/shop';
import {
  PRODUCT_MODAL_GAPS,
  displayDeliveryOptions,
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
    paymentMethods: [],
    ...over,
  };
}

describe('productModalSections (C12)', () => {
  it('activa galería, pago, descripción y límites solo con datos; entrega/reseñas/cards siempre', () => {
    expect(productModalSections(baseProduct())).toEqual({
      multiImageGallery: false,
      deliveryOptions: true,
      paymentOptions: false,
      descriptionCard: false,
      sellerAvailabilityCards: true,
      ratingSummary: true,
      reviewsSection: true,
      dailyLimitsFromProduct: false,
      highDemandQueue: false,
    });

    expect(
      productModalSections(
        baseProduct({
          images: ['a.webp', 'b.webp'],
          deliveryOptions: ['PICKUP', 'DELIVERY'],
          paymentMethods: ['efectivo', 'transfermovil'],
          description: 'Aceite de cocina',
          brand: 'PROGAS',
          rating: 4.5,
          dailyMinQuantityPerUser: 2,
          dailyMaxQuantityPerUser: 5,
          highDemandReservationQueue: true,
        }),
      ),
    ).toEqual({
      multiImageGallery: true,
      deliveryOptions: true,
      paymentOptions: true,
      descriptionCard: true,
      sellerAvailabilityCards: true,
      ratingSummary: true,
      reviewsSection: true,
      dailyLimitsFromProduct: true,
      highDemandQueue: true,
    });
  });

  it('documenta gaps sin inventar APIs', () => {
    expect(PRODUCT_MODAL_GAPS.reviewsTab).toBe(
      'implemented_via_productReviews_createReview_updateReview',
    );
    expect(PRODUCT_MODAL_GAPS.lotteryPanel).toBe('no_documented_buyer_api');
    expect(PRODUCT_MODAL_GAPS.dailyUsageQuery).toBe('selection_undocumented');
    expect(PRODUCT_MODAL_GAPS.fractionalQty).toBe('not_in_app_catalog_selection');
  });

  it('deduplica delivery options válidas', () => {
    expect(uniqueDeliveryOptions(['PICKUP', 'PICKUP', 'DELIVERY'])).toEqual([
      'PICKUP',
      'DELIVERY',
    ]);
  });

  it('displayDeliveryOptions cae a ambos si el catálogo viene vacío', () => {
    expect(displayDeliveryOptions([])).toEqual(['PICKUP', 'DELIVERY']);
    expect(displayDeliveryOptions(null)).toEqual(['PICKUP', 'DELIVERY']);
    expect(displayDeliveryOptions(['PICKUP'])).toEqual(['PICKUP']);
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
