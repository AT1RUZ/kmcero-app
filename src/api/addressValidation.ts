/**
 * Defaults Cuba para `AddressInput` GraphQL: en prod `zipCode` (y `country`) son `String!`.
 * C20: UI no pide CP; el cliente envía este default (mismo valor que fixtures / sampleAddr).
 *
 * Prod también exige `latitude` / `longitude` (`Float!`). El CRUD buyer no pide pin en mapa
 * (04 §Address); se envían coords por defecto de La Habana (zona CP 10400), nunca null/omit.
 */
export const DEFAULT_ADDRESS_ZIP_CODE = '10400';
export const DEFAULT_ADDRESS_COUNTRY = 'Cuba';
/** Centro aproximado La Habana (Plaza / Vedado), alineado a CP default 10400. */
export const DEFAULT_ADDRESS_LATITUDE = 23.1136;
export const DEFAULT_ADDRESS_LONGITUDE = -82.3666;

/** True si lat/lng son números finitos válidos para GraphQL `Float!`. */
export function isValidAddressCoords(latitude: unknown, longitude: unknown): boolean {
  return (
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

/** Valida carnet cubano de 11 dígitos (solo formato; el servidor valida dígito/FUC). */
export function isCubanIdCardFormat(value: string): boolean {
  return /^\d{11}$/.test(value.replace(/\D/g, ''));
}

/** CP cubano: 5 dígitos. */
export function isCubanZipCode(value: string): boolean {
  return /^\d{5}$/.test(value.trim());
}

/**
 * Móvil cubano: 8 dígitos empezando por 5 (guía 01 ejemplo `5351234567` = 53 + local).
 * Acepta `5xxxxxxx`, `53 5xxxxxxx` o `+53 5xxxxxxx`. Devuelve el local de 8 dígitos o null.
 */
export function normalizeCubanMobilePhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '');
  let local = digits;
  if (digits.length === 10 && digits.startsWith('53')) local = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('053')) local = digits.slice(3);
  else if (digits.length === 12 && digits.startsWith('535')) {
    // +53 ya sin '+' → 535… (10) suele ser el caso; 12 sería raro.
    local = digits.slice(-8);
  }
  return /^5\d{7}$/.test(local) ? local : null;
}

export function isCubanMobilePhone(raw: string): boolean {
  return normalizeCubanMobilePhone(raw) !== null;
}
