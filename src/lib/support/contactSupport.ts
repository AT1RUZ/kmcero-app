/**
 * Contactos C6: Telegram + email soporte (paridad web telegram-support / ban-contact).
 * Env app: EXPO_PUBLIC_TELEGRAM_SUPPORT_GROUP_URL, EXPO_PUBLIC_SUPPORT_EMAIL.
 */

/** Fallback alineado a web `lib/support/telegram-support.ts`. */
export const DEFAULT_TELEGRAM_SUPPORT_URL = 'https://t.me/+VHlKUA1KeWJmMmIx';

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

/** `mailto:` listo para Linking.openURL. */
export function buildSupportMailtoUrl(email: string, subject?: string): string {
  const trimmed = email.trim();
  if (!subject?.trim()) return `mailto:${trimmed}`;
  return `mailto:${trimmed}?subject=${encodeURIComponent(subject.trim())}`;
}
