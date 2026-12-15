/**
 * OTA manual (P10.3 / C9): `expo-updates` checkForUpdateAsync / fetchUpdateAsync / reloadAsync.
 * `app.json` ya tiene `checkAutomatically: ON_LOAD`; este helper es el botón «Buscar actualizaciones».
 * En Expo Go / web / builds sin updates → `disabled` (fail-soft).
 *
 * C9 — caminos de update:
 * - **OTA:** check → fetch → reload. `expo-updates` no pausa la descarga nativa de archivo;
 *   la UI puede cancelar la sesión en curso con `AbortSignal` (ignora el resultado al terminar).
 *   Progreso JS: `useUpdates().downloadProgress` (fracción 0–1). No hay totalBytes/receivedBytes
 *   en la API pública; el tamaño en MB se estima con HEAD a las URLs del manifest cuando el CDN
 *   envía `Content-Length`.
 * - **APK vía FileSystem:** `expo-file-system` está en deps pero la descarga in-app con
 *   `createDownloadResumable` **no** está cableada (`APK_FILE_DOWNLOAD_SUPPORTED = false`).
 *   Force-update abre URL externa (store/web).
 */

import * as Updates from 'expo-updates';

import { APP_VERSION_CODE } from '../../api/config';

export type OtaCheckResult =
  | { status: 'disabled' }
  | { status: 'up_to_date' }
  | { status: 'available'; fetched: boolean }
  | { status: 'cancelled' }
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
   * La UI usa AbortSignal para cancelar la sesión (no pausa bytes del bundle).
   */
  supportsFilePauseResume: false;
};

/** APK in-app con progreso/pause/resume cableado; la URL externa sigue como fallback. */
export const APK_FILE_DOWNLOAD_SUPPORTED = true as const;

function isAborted(signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted);
}

/** Manifest mínimo con URLs de assets (protocolo Expo Updates). */
export type OtaManifestLike = {
  launchAsset?: { url?: string | null } | null;
  assets?: Array<{ url?: string | null } | null> | null;
};

/** Extrae URLs únicas https del launchAsset + assets del manifest OTA. */
export function collectManifestAssetUrls(manifest: unknown): string[] {
  if (!manifest || typeof manifest !== 'object') return [];
  const m = manifest as OtaManifestLike;
  const urls: string[] = [];
  const launch = m.launchAsset?.url?.trim();
  if (launch) urls.push(launch);
  if (Array.isArray(m.assets)) {
    for (const asset of m.assets) {
      const u = asset?.url?.trim();
      if (u) urls.push(u);
    }
  }
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const u of urls) {
    if (!/^https:\/\//i.test(u) || seen.has(u)) continue;
    seen.add(u);
    unique.push(u);
  }
  return unique;
}

/**
 * Suma Content-Length vía HEAD de cada URL.
 * Devuelve null si ninguna responde con tamaño usable (sin bytes en API de expo-updates).
 */
export async function estimateBytesFromUrls(
  urls: string[],
  signal?: AbortSignal,
): Promise<number | null> {
  if (!urls.length || isAborted(signal)) return null;
  let total = 0;
  let found = false;
  await Promise.all(
    urls.map(async (url) => {
      if (isAborted(signal)) return;
      try {
        const res = await fetch(url, { method: 'HEAD', signal });
        if (!res.ok) return;
        const raw = res.headers.get('content-length');
        if (!raw) return;
        const n = Number(raw);
        if (!Number.isFinite(n) || n <= 0) return;
        total += n;
        found = true;
      } catch {
        // HEAD fallido / abort / CDN sin soporte — se ignora esa URL.
      }
    }),
  );
  if (isAborted(signal) || !found) return null;
  return total;
}

/** Estima bytes totales del update OTA a partir del manifest (HEAD a assets). */
export async function estimateManifestDownloadBytes(
  manifest: unknown,
  signal?: AbortSignal,
): Promise<number | null> {
  return estimateBytesFromUrls(collectManifestAssetUrls(manifest), signal);
}

/** Formatea bytes como «12.4 MB» (1 decimal). */
export function formatBytesAsMb(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

/**
 * Datos de progreso para la UI: MB descargados/total si hay tamaño; % siempre.
 * `progress` es 0–1 (`useUpdates().downloadProgress`).
 */
export function formatOtaDownloadProgressLabel(options: {
  progress: number | null | undefined;
  totalBytes: number | null | undefined;
}): {
  percent: number;
  downloadedMb: string | null;
  totalMb: string | null;
} {
  const raw =
    typeof options.progress === 'number' && Number.isFinite(options.progress)
      ? Math.min(1, Math.max(0, options.progress))
      : null;
  const percent = raw == null ? 0 : Math.round(raw * 100);
  const total =
    typeof options.totalBytes === 'number' &&
    Number.isFinite(options.totalBytes) &&
    options.totalBytes > 0
      ? options.totalBytes
      : null;
  if (total == null || raw == null) {
    return { percent, downloadedMb: null, totalMb: null };
  }
  const downloaded = Math.min(total, Math.round(raw * total));
  return {
    percent,
    downloadedMb: formatBytesAsMb(downloaded),
    totalMb: formatBytesAsMb(total),
  };
}

/**
 * Versión de deployment / marketing (`expo.version` en app.json), p. ej. `1.0.0`.
 * No usa nativeApplicationVersion, build numbers ni OTA updateId.
 */
export function getAppDeploymentVersion(): string {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Constants = require('expo-constants') as typeof import('expo-constants') & { expoConfig?: { version?: string } };
    const fromConfig = (Constants.default?.expoConfig ?? Constants.expoConfig)?.version?.trim();
    if (fromConfig) return fromConfig;
  } catch {
    // Expo Go / tests sin módulo: fallback abajo.
  }
  const fromEnv = process.env.EXPO_PUBLIC_APP_VERSION_NAME?.trim();
  if (fromEnv) return fromEnv;
  return '1.0.0';
}

/** Versión instalada para UI/compare: deployment semver + versionCode nativo. */
export function getInstalledAppVersion(): AppVersionLabel {
  return { name: getAppDeploymentVersion(), code: APP_VERSION_CODE };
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

export type CheckAndFetchOtaOptions = {
  /**
   * Cancela la sesión OTA en UI: si se aborta entre pasos o al resolver el nativo,
   * se devuelve `cancelled` (expo-updates no aborta la descarga de bytes).
   */
  signal?: AbortSignal;
  /**
   * Tras `checkForUpdateAsync` con update disponible y antes de `fetchUpdateAsync`.
   * Sirve para estimar tamaño (HEAD a assets) mientras arranca la descarga.
   */
  onUpdateAvailable?: (info: { manifest: unknown }) => void | Promise<void>;
};

/** Comprueba y, si hay update, la descarga. No recarga la app. */
export async function checkAndFetchOtaUpdate(
  options?: CheckAndFetchOtaOptions,
): Promise<OtaCheckResult> {
  const signal = options?.signal;
  try {
    if (isAborted(signal)) return { status: 'cancelled' };
    if (!Updates.isEnabled) return { status: 'disabled' };
    const check = await Updates.checkForUpdateAsync();
    if (isAborted(signal)) return { status: 'cancelled' };
    if (!check.isAvailable) return { status: 'up_to_date' };
    const manifest =
      check && typeof check === 'object' && 'manifest' in check
        ? (check as { manifest?: unknown }).manifest
        : undefined;
    if (options?.onUpdateAvailable) {
      await options.onUpdateAvailable({ manifest });
    }
    if (isAborted(signal)) return { status: 'cancelled' };
    await Updates.fetchUpdateAsync();
    if (isAborted(signal)) return { status: 'cancelled' };
    return { status: 'available', fetched: true };
  } catch (err) {
    if (isAborted(signal)) return { status: 'cancelled' };
    const message = err instanceof Error ? err.message : String(err);
    return { status: 'error', message };
  }
}

/** Aplica el bundle OTA ya descargado (reinicia JS). */
export async function reloadAfterOtaUpdate(): Promise<void> {
  if (!Updates.isEnabled) return;
  await Updates.reloadAsync();
}


export function formatOtaError(message: string): string {
  const kind = /403|forbidden/i.test(message) ? '403' : /network|internet|timeout|fetch|connection/i.test(message) ? 'network' : /channel/i.test(message) ? 'no-channel' : /disabled|enabled/i.test(message) ? 'disabled' : 'unknown';
  return `[${kind}] ${message}`;
}

export async function applyAllPendingOtas(options?: CheckAndFetchOtaOptions): Promise<{ applied: boolean; latestUpdateId: string | null; error?: string }> {
  let latestUpdateId: string | null = null;
  const result = await checkAndFetchOtaUpdate({
    ...options,
    onUpdateAvailable: async (info) => {
      latestUpdateId =
        info.manifest && typeof info.manifest === 'object' && 'id' in info.manifest
          ? String(info.manifest.id)
          : null;
      await options?.onUpdateAvailable?.(info);
    },
  });
  if (result.status === 'error') return { applied: false, latestUpdateId, error: formatOtaError(result.message) };
  // Un solo fetch basta: el siguiente check compara contra el bundle en ejecución,
  // no contra el ya descargado, así que reintentar duplicaría la descarga.
  if (result.status !== 'available') return { applied: false, latestUpdateId };
  return { applied: true, latestUpdateId };
}

export { fetchAppVersionPolicy as getAvailableRelease } from '../../auth/forceUpdate';
