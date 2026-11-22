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

/**
 * Si el flag está ON y no hay pins, falla al arrancar con un mensaje claro.
 * Con flag OFF la app funciona sin pinning (útil en Expo Go / túneles).
 */
export function assertTlsPinningConfig(): void {
  if (!TLS_PINNING_ENABLED) return;
  const pins = getTlsPins();
  if (pins.length === 0) {
    throw new Error(
      'EXPO_PUBLIC_ENABLE_TLS_PINNING=true pero EXPO_PUBLIC_TLS_PINS está vacío. ' +
        'Añade al menos 2 SPKI SHA-256 en base64 (leaf + backup), separados por coma, ' +
        'o desactiva el flag. El pinning nativo requiere EAS build (no Expo Go).',
    );
  }
  if (pins.length < 2) {
    console.warn(
      '[tlsPin] Se recomienda al menos 2 pins (leaf + backup) para rotación de certificado.',
    );
  }
}
