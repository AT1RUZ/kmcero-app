/**
 * Caducidad de reserva del carrito.
 * Fuente de verdad GraphQL: `CartItem.expiresAt` (vía ProductReservation).
 * El tipo `Cart` raíz de prod **no** expone `expiresAt` — no pedirlo ahí.
 */

export function parseCartExpiresAt(expiresAt?: string | null): number | null {
  if (!expiresAt) return null;
  const end = Date.parse(expiresAt);
  return Number.isFinite(end) ? end : null;
}

/** true si hay `expiresAt` válido y ya pasó. */
export function isCartExpired(expiresAt?: string | null, now = Date.now()): boolean {
  const end = parseCartExpiresAt(expiresAt);
  if (end == null) return false;
  return end <= now;
}

/** Segundos restantes (≥0). null si no hay fecha válida. */
export function cartExpiryRemainingSec(expiresAt?: string | null, now = Date.now()): number | null {
  const end = parseCartExpiresAt(expiresAt);
  if (end == null) return null;
  return Math.max(0, Math.floor((end - now) / 1000));
}

/** Cuenta atrás `MM:SS` (paridad web CartTimer) o null. */
export function formatCartExpiryCountdown(
  expiresAt?: string | null,
  now = Date.now(),
): string | null {
  const end = parseCartExpiresAt(expiresAt);
  if (end == null) return null;
  const diffMs = Math.max(0, end - now);
  const minutes = Math.floor((diffMs % 3_600_000) / 60_000);
  const seconds = Math.floor((diffMs % 60_000) / 1000);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  return `${pad2(minutes)}:${pad2(seconds)}`;
}

/**
 * ISO más temprana entre líneas con `expiresAt` válido (countdown del drawer).
 * null si ninguna línea trae fecha parseable.
 */
export function earliestCartItemExpiresAt(
  items: ReadonlyArray<{ expiresAt?: string | null }>,
): string | null {
  let bestIso: string | null = null;
  let bestMs = Number.POSITIVE_INFINITY;
  for (const item of items) {
    const ms = parseCartExpiresAt(item.expiresAt);
    if (ms == null) continue;
    if (ms < bestMs) {
      bestMs = ms;
      bestIso = item.expiresAt ?? null;
    }
  }
  return bestIso;
}

/** UI del timer en CartDrawer: debajo de la lista, encima del total (C19). */
export type CartExpiryFooterState =
  | { kind: 'expired' }
  | { kind: 'countdown'; label: string }
  | null;

/**
 * Resuelve si mostrar countdown o aviso de caducado encima del total.
 * Sin ítems o sin `expiresAt` válido → no mostrar (null).
 */
export function resolveCartExpiryFooter(
  expiresAt: string | null | undefined,
  itemCount: number,
  now = Date.now(),
): CartExpiryFooterState {
  if (itemCount <= 0) return null;
  if (isCartExpired(expiresAt, now)) return { kind: 'expired' };
  const label = formatCartExpiryCountdown(expiresAt, now);
  if (!label) return null;
  return { kind: 'countdown', label };
}
