/**
 * URLs / mailto de soporte (C6) — reexporta `lib/support/contactSupport`
 * con los nombres usados por ContactsScreen / paneles del hub.
 */

export {
  DEFAULT_TELEGRAM_SUPPORT_URL,
  buildSupportMailtoUrl as buildSupportMailto,
  getSupportEmail,
  getTelegramSupportUrl as getTelegramSupportGroupUrl,
  parseBanContact,
  pickSupportEmail,
  resolveSupportEmail,
  resolveTelegramSupportUrl,
} from '../../lib/support/contactSupport';
