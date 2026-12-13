/**
 * Etiquetas de coste de envío (detalle de producto + checkout).
 */

import { formatMoney, t } from '../../i18n';

export type ShippingCostInput = {
  shippingPrice?: number | null;
  freeShipping?: boolean;
};

/** ¿Hay dato de envío usable (gratis o precio numérico)? */
export function hasShippingCostInfo(input: ShippingCostInput): boolean {
  if (input.freeShipping === true) return true;
  return typeof input.shippingPrice === 'number' && Number.isFinite(input.shippingPrice);
}

/**
 * Texto de coste: «Gratis», «$X.XX» o null si no hay dato.
 * `freeShipping` o `shippingPrice === 0` → gratis.
 */
export function formatShippingCostLabel(input: ShippingCostInput): string | null {
  if (input.freeShipping === true) return t('shipping_free');
  if (typeof input.shippingPrice !== 'number' || !Number.isFinite(input.shippingPrice)) {
    return null;
  }
  if (input.shippingPrice <= 0) return t('shipping_free');
  return formatMoney(input.shippingPrice);
}

/** Sufijo en línea de checkout cuando el método es SHIPPING. */
export function checkoutLineShippingSuffix(input: ShippingCostInput): string {
  const label = formatShippingCostLabel(input);
  if (label === t('shipping_free')) {
    return `  ·  ${t('shipping_free')}`;
  }
  if (label) {
    return `  ·  + ${label} ${t('checkout_shipping_label').toLowerCase()}`;
  }
  return `  ·  ${t('checkout_shipping_label')}`;
}

/** Valor de la fila de totales (Gratis / dinero). */
export function checkoutTotalsShippingValue(
  shippingTotal: number,
  hasShippingLines: boolean,
): string {
  if (hasShippingLines && shippingTotal <= 0) return t('shipping_free');
  return formatMoney(shippingTotal);
}
