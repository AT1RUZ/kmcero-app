import type { BuyerTab } from './types';

/** Orden de las pestañas principales del shell buyer. */
export const BUYER_TAB_ORDER: readonly BuyerTab[] = ['shop', 'pedidos', 'cuenta'];

export type SwipeDirection = 'left' | 'right';

const SWIPE_MIN_HORIZONTAL_RATIO = 1.5;
const SWIPE_MIN_DISTANCE = 56;
const SWIPE_FLICK_MIN_DISTANCE = 24;
const SWIPE_FLICK_MIN_VELOCITY = 0.35;

/**
 * Interpreta un gesto como deslizamiento horizontal de pestaña.
 * Devuelve `null` si es un gesto vertical, demasiado corto o ambiguo.
 */
export function swipeDirectionFromGesture(
  dx: number,
  dy: number,
  vx = 0,
): SwipeDirection | null {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  if (absX <= absY * SWIPE_MIN_HORIZONTAL_RATIO) return null;
  if (absX >= SWIPE_MIN_DISTANCE) return dx < 0 ? 'left' : 'right';
  if (absX >= SWIPE_FLICK_MIN_DISTANCE && Math.abs(vx) >= SWIPE_FLICK_MIN_VELOCITY) {
    return vx < 0 ? 'left' : 'right';
  }
  return null;
}

/**
 * Pestaña adyacente en el orden Tienda → Pedidos → Más.
 * En los extremos no hay destino (`null`), no se da la vuelta.
 */
export function adjacentTab(active: BuyerTab, direction: SwipeDirection): BuyerTab | null {
  const index = BUYER_TAB_ORDER.indexOf(active);
  if (index < 0) return null;
  const target = direction === 'left' ? index + 1 : index - 1;
  return target >= 0 && target < BUYER_TAB_ORDER.length ? BUYER_TAB_ORDER[target] : null;
}
