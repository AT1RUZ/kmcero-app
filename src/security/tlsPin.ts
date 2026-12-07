/**
 * TLS certificate pinning (02 §4.1 capa 5).
 * Los pins SPKI SHA-256 (base64) se leen de EXPO_PUBLIC_TLS_PINS.
 * El pin nativo real se aplica en Android vía `plugins/withSslPinning.js` +
 * network_security_config (solo en EAS / development build, no en Expo Go).
 */

export const TLS_PINNING_ENABLED = process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING === 'true';

export const TLS_PIN_HOST =
  process.env.EXPO_PUBLIC_TLS_PIN_HOST?.trim() || 'www.kmcero.cu';

/** Lista de hashes SPKI SHA-256 en base64 (sin prefijo `sha256/`). */
export function getTlsPins(): string[] {
  const raw = process.env.EXPO_PUBLIC_TLS_PINS ?? '';
  return raw
    .split(/[,;\s]+/)
    .map((p: string) => p.trim())
    .filter((p: string) => p.length > 0);
}

const PIN_EXPIRATION_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Fecha de caducidad del pin-set (EXPO_PUBLIC_TLS_PIN_EXPIRATION, YYYY-MM-DD) o null.
 * La validación estricta ocurre en prebuild (`plugins/tlsPinExpiration.js`).
 */
export function getTlsPinExpiration(): string | null {
  const raw = process.env.EXPO_PUBLIC_TLS_PIN_EXPIRATION?.trim() ?? '';
  return PIN_EXPIRATION_RE.test(raw) ? raw : null;
}

/** true si el pin-set nativo ya no se aplica (Android ignora pins tras `expiration`). */
export function isTlsPinSetExpired(now: number = Date.now()): boolean {
  if (!TLS_PINNING_ENABLED) return false;
  const date = getTlsPinExpiration();
  if (!date) return false;
  const [y, m, d] = date.split('-').map(Number);
  return now >= Date.UTC(y, m - 1, d + 1);
}

/**
 * Si el flag está ON exige ≥2 pins SPKI (leaf + backup) — guía 06 §8.1.
 * Con flag OFF la app funciona sin pinning (útil en Expo Go / túneles).
 */
export function assertTlsPinningConfig(): void {
  if (!TLS_PINNING_ENABLED) return;
  const pins = getTlsPins();
  if (pins.length < 2) {
    throw new Error(
      'EXPO_PUBLIC_ENABLE_TLS_PINNING=true requiere ≥2 pins SPKI SHA-256 en base64 ' +
        '(leaf + backup) en EXPO_PUBLIC_TLS_PINS, separados por coma. ' +
        `Ahora hay ${pins.length}. Desactiva el flag o añade el pin de respaldo. ` +
        'El pinning nativo requiere EAS build (no Expo Go).',
    );
  }
}
