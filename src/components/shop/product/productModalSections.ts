import type { CatalogDeliveryOption, CatalogProduct } from '../../../api/shop';

/**
 * Qué secciones del modal se pueden pintar con datos/APIs ya documentados.
 * Reviews tab / lottery panel / usage query / fractional qty: ver gaps en tests.
 */
export type ProductModalSections = {
  /** Más de una imagen en `product.images`. */
  multiImageGallery: boolean;
  /** Chips PICKUP / DELIVERY si el array viene del catálogo. */
  deliveryOptions: boolean;
  /** Resumen rating si el nodo trae `rating` (selection app no lo pide hoy). */
  ratingSummary: boolean;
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
    deliveryOptions: product.deliveryOptions.length > 0,
    ratingSummary: typeof product.rating === 'number',
    dailyLimitsFromProduct: minQ > 1 || maxQ != null,
    highDemandQueue: Boolean(product.highDemandReservationQueue),
  };
}

/** Gaps C12: existen en docs/web pero no se implementan aquí sin selection/plan. */
export const PRODUCT_MODAL_GAPS = {
  /** 03-graphql: Reviews fuera de plan 1–10. */
  reviewsTab: 'out_of_plan' as const,
  /** Sin query buyer documentada para panel de sorteo; solo flag de cola en producto. */
  lotteryPanel: 'no_documented_buyer_api' as const,
  /** `userProductDailyUsage` catalogada pero sin selection set en docs → no inventar campos. */
  dailyUsageQuery: 'selection_undocumented' as const,
  /** `allowFractionalQuantity` / `quantityStep` en schema/web cart; no en CATALOG_PRODUCT_FIELDS app. */
  fractionalQty: 'not_in_app_catalog_selection' as const,
  /** `averageRating` / `reviewCount` en Prisma; selection catálogo app no los pide. */
  ratingFieldsInCatalogQuery: 'not_in_app_catalog_selection' as const,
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
