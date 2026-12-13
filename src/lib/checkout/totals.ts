/**
 * Totales de checkout (subtotal / envío / impuestos / total).
 * El servidor es la fuente de verdad al pagar; esto es solo UI previa.
 */

export type CheckoutLineForTotals = {
  quantity: number;
  unitPrice: number;
  shippingPrice?: number | null;
  deliveryMethod: 'SHIPPING' | 'PICKUP';
};

export type CheckoutTotals = {
  subtotal: number;
  shipping: number;
  tax: number;
  total: number;
};

export function computeCheckoutTotals(
  lines: CheckoutLineForTotals[],
  opts?: { tax?: number | null; shippingOverride?: number | null; totalOverride?: number | null },
): CheckoutTotals {
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const shipping =
    opts?.shippingOverride != null && Number.isFinite(opts.shippingOverride)
      ? Math.max(0, opts.shippingOverride)
      : lines.reduce((s, l) => {
          if (l.deliveryMethod !== 'SHIPPING') return s;
          const ship = typeof l.shippingPrice === 'number' ? l.shippingPrice : 0;
          return s + Math.max(0, ship);
        }, 0);
  const tax =
    opts?.tax != null && Number.isFinite(opts.tax) ? Math.max(0, opts.tax) : 0;
  const total =
    opts?.totalOverride != null && Number.isFinite(opts.totalOverride)
      ? Math.max(0, opts.totalOverride)
      : subtotal + shipping + tax;
  return { subtotal, shipping, tax, total };
}
