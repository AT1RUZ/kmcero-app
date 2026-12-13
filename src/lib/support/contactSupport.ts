/**
 * Soporte C6: Telegram + email (paridad web telegram-support / ban-contact).
 * Env app: EXPO_PUBLIC_TELEGRAM_SUPPORT_GROUP_URL, EXPO_PUBLIC_SUPPORT_EMAIL.
 * Email dinámico: GET /api/auth/ban-status → contact.adminEmail.
 */

/** Fallback alineado a web `lib/support/telegram-support.ts`. */
export const DEFAULT_TELEGRAM_SUPPORT_URL = 'https://t.me/+VHlKUA1KeWJmMmIx';

export type BanContactInfo = {
  adminEmail: string | null;
  telegramUrl: string | null;
  siteName: string | null;
};

export function resolveTelegramSupportUrl(envValue: string | undefined): string {
  const raw = (envValue ?? '').trim();
  if (raw && /^https:\/\//i.test(raw)) return raw;
  return DEFAULT_TELEGRAM_SUPPORT_URL;
}

export function getTelegramSupportUrl(): string {
  return resolveTelegramSupportUrl(process.env.EXPO_PUBLIC_TELEGRAM_SUPPORT_GROUP_URL);
}

/**
 * Email público de soporte. En web sale de ban-contact / ADMIN_EMAIL / SUPPORT_EMAIL;
 * en app solo variables EXPO_PUBLIC_* (sin secretos de servidor).
 */
export function resolveSupportEmail(envValue: string | undefined): string | null {
  const raw = (envValue ?? '').trim();
  if (!raw || !raw.includes('@')) return null;
  return raw;
}

export function getSupportEmail(): string | null {
  return resolveSupportEmail(process.env.EXPO_PUBLIC_SUPPORT_EMAIL);
}

/**
 * Preferir `adminEmail` de ban-status; si falta, fallback de build `EXPO_PUBLIC_SUPPORT_EMAIL`.
 */
export function pickSupportEmail(
  dynamicEmail: string | null | undefined,
  envFallback: string | undefined = process.env.EXPO_PUBLIC_SUPPORT_EMAIL,
): string | null {
  return resolveSupportEmail(dynamicEmail ?? undefined) ?? resolveSupportEmail(envFallback);
}

/** Extrae campos de `ban-status.contact` (shape flexible del backend). */
export function parseBanContact(contact: unknown): BanContactInfo {
  if (!contact || typeof contact !== 'object') {
    return { adminEmail: null, telegramUrl: null, siteName: null };
  }
  const o = contact as Record<string, unknown>;
  const adminRaw = typeof o.adminEmail === 'string' ? o.adminEmail : undefined;
  const telegramRaw = typeof o.telegramUrl === 'string' ? o.telegramUrl : undefined;
  const siteRaw = typeof o.siteName === 'string' ? o.siteName : undefined;
  return {
    adminEmail: resolveSupportEmail(adminRaw),
    telegramUrl: telegramRaw?.trim() ? telegramRaw.trim() : null,
    siteName: siteRaw?.trim() ? siteRaw.trim() : null,
  };
}

/** `mailto:` listo para Linking.openURL (asunto y cuerpo opcionales, URL-encoded). */
export function buildSupportMailtoUrl(email: string, subject?: string, body?: string): string {
  const trimmed = email.trim();
  const parts: string[] = [];
  if (subject?.trim()) parts.push(`subject=${encodeURIComponent(subject.trim())}`);
  if (body?.trim()) parts.push(`body=${encodeURIComponent(body.trim())}`);
  if (!parts.length) return `mailto:${trimmed}`;
  return `mailto:${trimmed}?${parts.join('&')}`;
}
