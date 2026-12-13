/**
 * Entrega en checkout: UI Envío/Recoger ↔ enum API `SHIPPING` | `PICKUP`.
 * El catálogo expone `DELIVERY`; createOrder/pay usan `SHIPPING` (md §4.2).
 */

import type { CatalogDeliveryOption } from '../../api/shop';
import type { ItemDeliveryMethod } from '../../api/types';

export type CheckoutDeliveryUi = 'SHIPPING' | 'PICKUP';

/** Opciones UI disponibles según `product.deliveryOptions` del carrito. */
export function availableDeliveryOptions(
  opts: CatalogDeliveryOption[] | undefined | null,
): CheckoutDeliveryUi[] {
  const set = new Set<CheckoutDeliveryUi>();
  for (const o of opts ?? []) {
    if (o === 'PICKUP') set.add('PICKUP');
    if (o === 'DELIVERY') set.add('SHIPPING');
  }
  if (set.size === 0) {
    // Sin flags: permitir ambos; el servidor valida.
    return ['SHIPPING', 'PICKUP'];
  }
  return (['SHIPPING', 'PICKUP'] as const).filter((x) => set.has(x));
}

export function defaultDeliveryOption(
  opts: CatalogDeliveryOption[] | undefined | null,
): CheckoutDeliveryUi {
  const avail = availableDeliveryOptions(opts);
  return avail[0] ?? 'SHIPPING';
}

/** Valor canónico para `itemDeliveryMethods[].deliveryMethod`. */
export function toApiDeliveryMethod(ui: CheckoutDeliveryUi): 'SHIPPING' | 'PICKUP' {
  return ui;
}

export type DeliveryChoice = {
  productId: string;
  deliveryMethod: CheckoutDeliveryUi;
  branchId?: string | null;
};

export function buildItemDeliveryMethods(choices: DeliveryChoice[]): ItemDeliveryMethod[] {
  return choices.map((c) => {
    const deliveryMethod = toApiDeliveryMethod(c.deliveryMethod);
    const row: ItemDeliveryMethod = {
      productId: c.productId,
      deliveryMethod,
    };
    if (deliveryMethod === 'PICKUP' && c.branchId) {
      row.branchId = c.branchId;
    }
    return row;
  });
}
