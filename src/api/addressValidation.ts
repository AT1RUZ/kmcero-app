/** Valida carnet cubano de 11 dígitos (solo formato; el servidor valida dígito/FUC). */
export function isCubanIdCardFormat(value: string): boolean {
  return /^\d{11}$/.test(value.replace(/\D/g, ''));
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
