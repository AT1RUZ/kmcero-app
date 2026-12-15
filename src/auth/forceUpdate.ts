/**
 * Force-update (05 §7.1 + guía 04).
 *
 * Backend `GET /api/app/version` es **PROPUESTA** (no está en inventario 01).
 * El cliente intenta la ruta tipada y hace fail-open ante 404/red.
 * Fallback local: `EXPO_PUBLIC_MIN_VERSION_CODE` (bloqueo duro si el build es más viejo).
 */

import { Platform } from 'react-native';

import {
  APP_PACKAGE_ID,
  APP_CHANNEL,
  APP_VERSION_CODE,
  buildHeaders,
} from '../api/config';
import { rawFetch, readBody } from '../api/transport';

/** Respuesta tipada del endpoint propuesto `GET /api/app/version`. */
export type AppVersionPolicy = {
  minVersionCode: number;
  latestVersionCode: number;
  latestVersionName?: string;
  forceUpdate: boolean;
  updateUrl: string;
  /** URL directa del APK en el CDN de Expo (la descarga no pasa por el servidor). */
  apkUrl?: string | null;
  message?: string | null;
  apkSizeBytes?: number;
  apkSha256?: string;
  highlights?: string[];
  publishedAt?: string;
};

export type VersionGateResult = {
  /** Bloqueo duro: no se puede continuar. */
  hardBlock: boolean;
  /** Aviso suave: se puede continuar (banner). */
  softWarn: boolean;
  currentCode: number;
  minCode: number | null;
  latestCode: number | null;
  updateUrl: string | null;
  message: string | null;
  /** Origen de la decisión. */
  source: 'local' | 'remote' | 'none';
  /** Política remota cruda si se obtuvo. */
  policy: AppVersionPolicy | null;
};

const DEFAULT_UPDATE_URL = 'https://www.kmcero.cu/api/app/download';

/**
 * Compara `APP_VERSION_CODE` con `EXPO_PUBLIC_MIN_VERSION_CODE` si está definido.
 * Sin variable → nunca bloquea.
 */
export function checkMinVersion(): VersionGateResult {
  const raw = (process.env.EXPO_PUBLIC_MIN_VERSION_CODE ?? '').trim();
  if (!raw) {
    return {
      hardBlock: false,
      softWarn: false,
      currentCode: APP_VERSION_CODE,
      minCode: null,
      latestCode: null,
      updateUrl: null,
      message: null,
      source: 'none',
      policy: null,
    };
  }
  const minCode = Number.parseInt(raw, 10);
  if (!Number.isFinite(minCode) || minCode <= 0) {
    return {
      hardBlock: false,
      softWarn: false,
      currentCode: APP_VERSION_CODE,
      minCode: null,
      latestCode: null,
      updateUrl: null,
      message: null,
      source: 'none',
      policy: null,
    };
  }
  const hardBlock = APP_VERSION_CODE < minCode;
  return {
    hardBlock,
    softWarn: false,
    currentCode: APP_VERSION_CODE,
    minCode,
    latestCode: minCode,
    updateUrl: hardBlock ? DEFAULT_UPDATE_URL : null,
    message: hardBlock
      ? `Esta versión (${APP_VERSION_CODE}) está desactualizada. Actualiza a ${minCode} o superior.`
      : null,
    source: 'local',
    policy: null,
  };
}

/** @internal Expuesto para tests unitarios del parser tipado. */
export function parsePolicyForTest(body: unknown): AppVersionPolicy | null {
  return parsePolicy(body);
}

function parsePolicy(body: unknown): AppVersionPolicy | null {
  if (!body || typeof body !== 'object') return null;
  const o = body as Record<string, unknown>;
  const minVersionCode = Number(o.minVersionCode);
  const latestVersionCode = Number(o.latestVersionCode ?? minVersionCode);
  if (!Number.isFinite(minVersionCode) || minVersionCode <= 0) return null;
  const updateUrl =
    typeof o.updateUrl === 'string' && o.updateUrl.trim()
      ? o.updateUrl.trim()
      : DEFAULT_UPDATE_URL;
  return {
    minVersionCode,
    latestVersionCode: Number.isFinite(latestVersionCode) ? latestVersionCode : minVersionCode,
    latestVersionName: typeof o.latestVersionName === 'string' ? o.latestVersionName : undefined,
    apkSizeBytes: Number.isSafeInteger(o.apkSizeBytes) && Number(o.apkSizeBytes) > 0 ? Number(o.apkSizeBytes) : undefined,
    apkUrl: typeof o.apkUrl === 'string' && /^https:\/\//i.test(o.apkUrl) ? o.apkUrl : null,
    apkSha256: typeof o.apkSha256 === "string" && /^[a-f0-9]{64}$/i.test(o.apkSha256) ? o.apkSha256.toLowerCase() : undefined,
    highlights: Array.isArray(o.highlights) ? o.highlights.filter((v): v is string => typeof v === "string") : [],
    publishedAt: typeof o.publishedAt === "string" ? o.publishedAt : undefined,
    forceUpdate: Boolean(o.forceUpdate),
    updateUrl,
    message: typeof o.message === 'string' ? o.message : null,
  };
}

/**
 * Stub tipado: llama `GET /api/app/version`.
 * 404 / red / cuerpo inválido → `null` (fail-open; requiere backend §7.1).
 */
export async function fetchAppVersionPolicy(): Promise<AppVersionPolicy | null> {
  const platform = Platform.OS === 'ios' ? 'ios' : 'android';
  const path =
    `/api/app/version?platform=${encodeURIComponent(platform)}` +
    `&packageId=${encodeURIComponent(APP_PACKAGE_ID)}` +
    `&versionCode=${encodeURIComponent(String(APP_VERSION_CODE))}` +
    `&channel=${encodeURIComponent(APP_CHANNEL)}`;

  try {
    const res = await rawFetch(path, {
      method: 'GET',
      headers: buildHeaders(),
      timeoutMs: 8_000,
    });
    if (res.status === 404 || !res.ok) return null;
    const body = await readBody(res);
    return parsePolicy(body);
  } catch {
    return null;
  }
}

/**
 * Combina política remota (si existe) + mínimo local.
 * Fail-open ante backend ausente; el mínimo local sí puede bloquear.
 */
export async function resolveVersionGate(): Promise<VersionGateResult> {
  const local = checkMinVersion();
  if (local.hardBlock) return local;

  const policy = await fetchAppVersionPolicy();
  if (!policy) return local;

  const belowMin = APP_VERSION_CODE < policy.minVersionCode;
  const hardBlock = Boolean(policy.forceUpdate && belowMin);
  const softWarn =
    !hardBlock &&
    (belowMin || APP_VERSION_CODE < policy.latestVersionCode);

  if (!hardBlock && !softWarn) {
    return {
      hardBlock: false,
      softWarn: false,
      currentCode: APP_VERSION_CODE,
      minCode: policy.minVersionCode,
      latestCode: policy.latestVersionCode,
      updateUrl: policy.updateUrl,
      message: null,
      source: 'remote',
      policy,
    };
  }

  const defaultMsg = hardBlock
    ? `Debes actualizar KM CERO (mínimo ${policy.minVersionCode}${
        policy.latestVersionName ? ` / ${policy.latestVersionName}` : ''
      }).`
    : `Hay una versión más reciente (${policy.latestVersionName ?? policy.latestVersionCode}).`;

  return {
    hardBlock,
    softWarn,
    currentCode: APP_VERSION_CODE,
    minCode: policy.minVersionCode,
    latestCode: policy.latestVersionCode,
    updateUrl: policy.updateUrl,
    message: policy.message?.trim() || defaultMsg,
    source: 'remote',
    policy,
  };
}

/** @deprecated Usar `resolveVersionGate`. Conservado para tests / compat. */
export async function fetchMinVersionRemote(): Promise<VersionGateResult> {
  return resolveVersionGate();
}
