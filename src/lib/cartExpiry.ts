/**
 * Caducidad del carrito (opcional):
 * si hay `expiresAt` en el modelo cliente, countdown/banner; si no, no se muestra.
 * El schema GraphQL `Cart` de prod no expone este campo.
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

/** Cuenta atrás `m:ss` o null. */
export function formatCartExpiryCountdown(
  expiresAt?: string | null,
  now = Date.now(),
): string | null {
  const sec = cartExpiryRemainingSec(expiresAt, now);
  if (sec == null) return null;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}
