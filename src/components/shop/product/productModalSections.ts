import type { CatalogDeliveryOption, CatalogProduct } from '../../../api/shop';

/**
 * Qué secciones del modal se pueden pintar con datos/APIs ya documentados.
 * Lottery / usage query / fractional qty: ver gaps en tests.
 */
export type ProductModalSections = {
  /** Más de una imagen en `product.images`. */
  multiImageGallery: boolean;
  /**
   * Métodos de entrega: siempre visibles.
   * Si el catálogo trae array vacío, la UI usa fallback PICKUP+DELIVERY (como checkout).
   */
  deliveryOptions: boolean;
  /** Chips de métodos de pago si el seller expone flags. */
  paymentOptions: boolean;
  /** Card de descripción si hay texto. */
  descriptionCard: boolean;
  /** Cards VENDEDOR + DISPONIBILIDAD (siempre). */
  sellerAvailabilityCards: boolean;
  /**
   * Resumen de estrellas + conteo (o mensaje vacío) siempre en cabecera,
   * antes de las acciones de reseña / carrito.
   */
  ratingSummary: boolean;
  /** Sección reseñas (query `productReviews`). */
  reviewsSection: boolean;
  /** Texto de límites diarios desde dailyMin/Max del producto. */
  dailyLimitsFromProduct: boolean;
  /** Hint de cola / alta demanda (`highDemandReservationQueue`). */
  highDemandQueue: boolean;
};

export function productModalSections(product: CatalogProduct): ProductModalSections {
  const minQ = Math.max(1, product.dailyMinQuantityPerUser ?? 1);
  const maxQ = product.dailyMaxQuantityPerUser;
  return {
    multiImageGallery: product.images.length > 1,
    deliveryOptions: true,
    paymentOptions: product.paymentMethods.length > 0,
    descriptionCard: Boolean(product.description?.trim()),
    sellerAvailabilityCards: true,
    ratingSummary: true,
    reviewsSection: true,
    dailyLimitsFromProduct: minQ > 1 || maxQ != null,
    highDemandQueue: Boolean(product.highDemandReservationQueue),
  };
}

/** Gaps C12: existen en docs/web pero no se implementan aquí sin selection/plan. */
export const PRODUCT_MODAL_GAPS = {
  /**
   * Reseñas: UI + `productReviews` + `createReview` / `updateReview`
   * (best-effort CreateReviewInput / UpdateReviewInput).
   * Vacío / error honestos si API sin datos o schema distinto.
   */
  reviewsTab: 'implemented_via_productReviews_createReview_updateReview' as const,
  /** Sin query buyer documentada para panel de sorteo; solo flag de cola en producto. */
  lotteryPanel: 'no_documented_buyer_api' as const,
  /** `userProductDailyUsage` catalogada pero sin selection set en docs → no inventar campos. */
  dailyUsageQuery: 'selection_undocumented' as const,
  /** `allowFractionalQuantity` / `quantityStep` en schema/web cart; no en CATALOG_PRODUCT_FIELDS app. */
  fractionalQty: 'not_in_app_catalog_selection' as const,
} as const;

export function uniqueDeliveryOptions(
  options: CatalogDeliveryOption[],
): CatalogDeliveryOption[] {
  const seen = new Set<CatalogDeliveryOption>();
  const out: CatalogDeliveryOption[] = [];
  for (const opt of options) {
    if (opt !== 'PICKUP' && opt !== 'DELIVERY') continue;
    if (seen.has(opt)) continue;
    seen.add(opt);
    out.push(opt);
  }
  return out;
}

/**
 * Opciones a mostrar en el modal.
 * Paridad con checkout: sin flags del catálogo → ambos (el servidor valida).
 */
export function displayDeliveryOptions(
  options: CatalogDeliveryOption[] | undefined | null,
): CatalogDeliveryOption[] {
  const unique = uniqueDeliveryOptions(options ?? []);
  if (unique.length === 0) return ['PICKUP', 'DELIVERY'];
  return unique;
}
