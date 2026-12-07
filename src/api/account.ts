/**
 * Borrado de cuenta (requisito Play Store).
 * Guía 01: no hay mutation/REST de deleteAccount todavía.
 * La app ofrece UI + enlace web configurable y cierra sesión local.
 */

import { Linking } from 'react-native';

import { logout } from './auth';

/** URL pública de política de privacidad (EXPO_PUBLIC — visible en el APK; no es secreto). */
export function getPrivacyPolicyUrl(): string | null {
  const raw = (process.env.EXPO_PUBLIC_PRIVACY_POLICY_URL ?? '').trim();
  return raw || null;
}

/**
 * Formulario web de borrado / soporte. Si falta, se puede reutilizar la política
 * o dejar que la UI muestre el aviso de endpoint pendiente.
 */
export function getAccountDeletionUrl(): string | null {
  const raw = (process.env.EXPO_PUBLIC_ACCOUNT_DELETION_URL ?? '').trim();
  if (raw) return raw;
  return getPrivacyPolicyUrl();
}

/**
 * Flujo mínimo Play Store:
 * 1) Abrir URL web de solicitud (si existe).
 * 2) Cerrar sesión local (JWT / x-cs).
 *
 * Propuesta backend (guía 01): mutation `deleteMyAccount` o
 * `DELETE /api/account` con Bearer + confirmación (email/código) que anonimize
 * o borre el usuario y revoque sesiones (`authVersion++`).
 */
export async function requestAccountDeletionLocal(): Promise<{ openedWeb: boolean }> {
  const url = getAccountDeletionUrl();
  let openedWeb = false;
  if (url) {
    openedWeb = await Linking.openURL(url).then(
      () => true,
      () => false,
    );
  }
  await logout();
  return { openedWeb };
}
