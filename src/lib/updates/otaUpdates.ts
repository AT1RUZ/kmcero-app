/**
 * OTA manual (P10.3 / C9): `expo-updates` checkForUpdateAsync / fetchUpdateAsync / reloadAsync.
 * `app.json` ya tiene `checkAutomatically: ON_LOAD`; este helper es el botón «Buscar actualizaciones».
 * En Expo Go / web / builds sin updates → `disabled` (fail-soft).
 *
 * C9 — caminos de update:
 * - **OTA:** check → fetch → reload. No hay progreso de archivo ni pause/resume (bundle JS).
 * - **APK vía FileSystem:** no cableado en este repo (sin `expo-file-system` /
 *   `createDownloadResumable`). Force-update abre URL externa (store/web).
 */

import * as Updates from 'expo-updates';

import { APP_VERSION_CODE, APP_VERSION_NAME } from '../../api/config';

export type OtaCheckResult =
  | { status: 'disabled' }
  | { status: 'up_to_date' }
  | { status: 'available'; fetched: boolean }
  | { status: 'error'; message: string };

export type AppVersionLabel = {
  name: string;
  code: number;
};

export type OtaRuntimeInfo = {
  enabled: boolean;
  channel: string | null;
  updateId: string | null;
  runtimeVersion: string | null;
  /**
   * Siempre false: expo-updates no expone pause/resume de descarga de archivo.
   * Un downloader APK con FileSystem sí lo haría; hoy no existe ese path.
   */
  supportsFilePauseResume: false;
};

/** Gap C9: sin `expo-file-system` no hay progreso/pause/resume/retry de APK in-app. */
export const APK_FILE_DOWNLOAD_SUPPORTED = false as const;

/** Versión instalada del binario (name/code nativo o EXPO_PUBLIC_*). */
export function getInstalledAppVersion(): AppVersionLabel {
  return { name: APP_VERSION_NAME, code: APP_VERSION_CODE };
}

/** Metadatos runtime de expo-updates (fail-soft si el módulo no aporta datos). */
export function getOtaRuntimeInfo(): OtaRuntimeInfo {
  try {
    return {
      enabled: Boolean(Updates.isEnabled),
      channel: typeof Updates.channel === 'string' ? Updates.channel : null,
      updateId: typeof Updates.updateId === 'string' ? Updates.updateId : null,
      runtimeVersion:
        typeof Updates.runtimeVersion === 'string' ? Updates.runtimeVersion : null,
      supportsFilePauseResume: false,
    };
  } catch {
    return {
      enabled: false,
      channel: null,
      updateId: null,
      runtimeVersion: null,
      supportsFilePauseResume: false,
    };
  }
}

/** Etiqueta «name (code)» o solo code/name si falta uno. */
export function formatVersionLabel(version: {
  name?: string | null;
  code?: number | null;
}): string {
  const name = version.name?.trim() || '';
  const code =
    typeof version.code === 'number' && Number.isFinite(version.code) ? version.code : null;
  if (name && code != null) return `${name} (${code})`;
  if (name) return name;
  if (code != null) return String(code);
  return '—';
}

/**
 * True solo si la URL parece un APK directo https.
 * Aunque sea true, `APK_FILE_DOWNLOAD_SUPPORTED` sigue false hasta cablear FileSystem.
 */
export function looksLikeApkDownloadUrl(raw?: string | null): boolean {
  const url = raw?.trim();
  if (!url || !/^https:\/\//i.test(url)) return false;
  try {
    const path = new URL(url).pathname.toLowerCase();
    return path.endsWith('.apk');
  } catch {
    return /\.apk(\?|#|$)/i.test(url);
  }
}

/** Comprueba y, si hay update, la descarga. No recarga la app. */
export async function checkAndFetchOtaUpdate(): Promise<OtaCheckResult> {
  try {
    if (!Updates.isEnabled) return { status: 'disabled' };
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return { status: 'up_to_date' };
    await Updates.fetchUpdateAsync();
    return { status: 'available', fetched: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: 'error', message };
  }
}

/** Aplica el bundle OTA ya descargado (reinicia JS). */
export async function reloadAfterOtaUpdate(): Promise<void> {
  if (!Updates.isEnabled) return;
  await Updates.reloadAsync();
}
