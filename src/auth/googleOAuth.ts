/**
 * Google OAuth con expo-auth-session (02 §3.3).
 * Client IDs solo desde EXPO_PUBLIC_* — no hay valores inventados.
 *
 * TODO: Google Auth se implementará más adelante.
 * Por ahora el feature está apagado (EXPO_PUBLIC_ENABLE_GOOGLE_AUTH≠true).
 * No inicializar el provider de Expo si el flag está off o faltan Client IDs
 * de plataforma: `useIdTokenAuthRequest` lanza (p. ej. androidClientId) y tumba la UI.
 */

import type { AuthSessionResult } from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

export type GoogleOAuthMode = 'login' | 'register';

export interface GoogleClientIds {
  webClientId?: string;
  androidClientId?: string;
  iosClientId?: string;
}

/** Opt-in explícito. Ausente / cualquier valor distinto de "true" → apagado. */
export function isGoogleAuthFeatureEnabled(): boolean {
  return (process.env.EXPO_PUBLIC_ENABLE_GOOGLE_AUTH ?? '').trim().toLowerCase() === 'true';
}

export function getGoogleClientIds(): GoogleClientIds {
  return {
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined,
  };
}

/**
 * `true` solo si el feature está ON y hay Client IDs suficientes para esta plataforma.
 * Si es `false`, no montar UI Google ni llamar a `useGoogleAuthRequest`.
 */
export function isGoogleOAuthConfigured(): boolean {
  if (!isGoogleAuthFeatureEnabled()) return false;
  const ids = getGoogleClientIds();
  // id_token flow: webClientId es la base; Android/iOS exigen su Client ID nativo.
  if (!ids.webClientId) return false;
  if (Platform.OS === 'android') return Boolean(ids.androidClientId);
  if (Platform.OS === 'ios') return Boolean(ids.iosClientId);
  return true;
}

if (isGoogleAuthFeatureEnabled()) {
  WebBrowser.maybeCompleteAuthSession();
}

/**
 * Hook de AuthRequest de Google (prioriza id_token = `credential` en el backend).
 * Solo llamar desde un componente montado cuando `isGoogleOAuthConfigured()` es true.
 * Si se llama sin IDs de plataforma, Expo lanza (p. ej. androidClientId).
 */
export function useGoogleAuthRequest() {
  const ids = getGoogleClientIds();
  return Google.useIdTokenAuthRequest({
    webClientId: ids.webClientId,
    androidClientId: ids.androidClientId,
    iosClientId: ids.iosClientId,
  });
}

/** Extrae credential (id_token) o access_token de la respuesta de expo-auth-session. */
export function extractGoogleTokens(response: AuthSessionResult | null): {
  credential?: string;
  accessToken?: string;
} | null {
  if (!response || response.type !== 'success') return null;
  const params = response.params as Record<string, string | undefined>;
  const idToken =
    params.id_token ??
    (response.authentication as { idToken?: string } | null)?.idToken ??
    undefined;
  const accessToken =
    params.access_token ?? response.authentication?.accessToken ?? undefined;
  if (!idToken && !accessToken) return null;
  return {
    credential: typeof idToken === 'string' ? idToken : undefined,
    accessToken: typeof accessToken === 'string' ? accessToken : undefined,
  };
}
