/**
 * Expiración del pin-set TLS Android (`<pin-set expiration="YYYY-MM-DD">`).
 *
 * Pasada la fecha, Android deja de exigir los pins y confía solo en las CAs del sistema:
 * evita dejar inservibles instalaciones antiguas si la rotación falla, a costa de perder
 * el pinning en esas instalaciones. Ver README → «TLS pinning: rotación y expiración».
 *
 * CommonJS puro (sin dependencias de Expo) para poder testearlo desde Jest.
 */

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const WARN_DAYS_BEFORE = 60;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * @param {string | undefined | null} raw
 * @returns {string | null} fecha normalizada o null si no está configurada
 * @throws si el formato o la fecha no son válidos
 */
function parseTlsPinExpiration(raw) {
  const value = String(raw == null ? '' : raw).trim();
  if (!value) return null;
  const m = DATE_RE.exec(value);
  if (!m) {
    throw new Error(
      `EXPO_PUBLIC_TLS_PIN_EXPIRATION="${value}" no tiene formato YYYY-MM-DD.`,
    );
  }
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    throw new Error(`EXPO_PUBLIC_TLS_PIN_EXPIRATION="${value}" no es una fecha real.`);
  }
  return value;
}

/** Fin del día de expiración (UTC) en ms. */
function expirationEndMs(date) {
  const [y, mo, d] = date.split('-').map(Number);
  return Date.UTC(y, mo - 1, d + 1);
}

/**
 * @param {string | null} date
 * @param {number} [now]
 */
function isTlsPinSetExpired(date, now = Date.now()) {
  if (!date) return false;
  return now >= expirationEndMs(date);
}

/**
 * Validación en prebuild/EAS: un pin-set ya caducado equivaldría a publicar sin pinning.
 * @param {string | undefined | null} raw
 * @param {number} [now]
 * @returns {{ expiration: string | null, warning: string | null }}
 */
function resolveTlsPinExpirationForBuild(raw, now = Date.now()) {
  const expiration = parseTlsPinExpiration(raw);
  if (!expiration) {
    return {
      expiration: null,
      warning:
        'withSslPinning: sin EXPO_PUBLIC_TLS_PIN_EXPIRATION el pin-set no caduca; ' +
        'si ambos pins quedan obsoletos, las instalaciones existentes no podrán conectar ' +
        'hasta actualizar la app.',
    };
  }
  if (isTlsPinSetExpired(expiration, now)) {
    throw new Error(
      `withSslPinning: EXPO_PUBLIC_TLS_PIN_EXPIRATION=${expiration} ya ha pasado; ` +
        'el build saldría sin pinning efectivo. Usa una fecha futura.',
    );
  }
  const daysLeft = Math.floor((expirationEndMs(expiration) - now) / DAY_MS);
  return {
    expiration,
    warning:
      daysLeft < WARN_DAYS_BEFORE
        ? `withSslPinning: el pin-set caduca en ${daysLeft} días (${expiration}).`
        : null,
  };
}

module.exports = {
  parseTlsPinExpiration,
  isTlsPinSetExpired,
  resolveTlsPinExpirationForBuild,
  WARN_DAYS_BEFORE,
};
