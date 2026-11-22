/**
 * Google OAuth con expo-auth-session (02 §3.3).
 * Client IDs solo desde EXPO_PUBLIC_* — no hay valores inventados.
 */

import type { AuthSessionResult } from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';

WebBrowser.maybeCompleteAuthSession();

export type GoogleOAuthMode = 'login' | 'register';

export interface GoogleClientIds {
  webClientId?: string;
  androidClientId?: string;
  iosClientId?: string;
}

export function getGoogleClientIds(): GoogleClientIds {
  return {
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined,
  };
}

/** `true` si hay al menos un Client ID configurado para iniciar el flujo. */
export function isGoogleOAuthConfigured(): boolean {
  const ids = getGoogleClientIds();
  return Boolean(ids.webClientId || ids.androidClientId || ids.iosClientId);
}

/**
 * Hook de AuthRequest de Google (prioriza id_token = `credential` en el backend).
 * Usar desde pantallas Login/Register.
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
