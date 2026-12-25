/**
 * Almacenamiento seguro de credenciales de sesión (03 §5.3, 02 §3.4):
 * JWT (Bearer), humanPass (x-cs), device-pass (x-dp), metadatos de instalación y caché de usuario.
 * expo-secure-store usa Keystore (Android) / Keychain (iOS). En web no hay almacén seguro:
 * los valores viven solo en memoria y se pierden al recargar.
 */

import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { base64UrlToBytes, bytesToUtf8 } from './crypto/encoding';

const KEYS = {
  JWT: 'kmcero.auth.jwt',
  /** Refresh token rotativo — solo si el backend lo emite (05 §7.2 PROPUESTA). */
  REFRESH_TOKEN: 'kmcero.auth.refresh_token',
  HUMAN_PASS: 'kmcero.auth.human_pass',
  DEVICE_PASS: 'kmcero.attest.device_pass',
  INSTALLATION_META: 'kmcero.attest.installation',
  USER_CACHE: 'kmcero.auth.user_cache',
  /** POST pay sin respuesta (`{ at, resumeOrderNumber }`): sobrevive a reinicios de la app. */
  UNCERTAIN_PAY: 'kmcero.pay.uncertain',
  /** Pedidos TM iniciados (orderNumbers) para retomar si `myOrders` aún no los lista. */
  TM_ORDER_NUMBERS: 'kmcero.pay.tm_order_numbers',
  /** `resumeOrderNumber` tras `TM_REGISTER_PENDING` (sobrevive al cerrar el modal). */
  TM_PENDING_RESUME: 'kmcero.pay.tm_pending_resume',
  /** Última sesión QR/payload TM activa (si Android mata la app durante el pago). */
  TM_ACTIVE_PAY: 'kmcero.pay.tm_active',
  /**
   * Credenciales del login con contraseña (Keystore/Keychain): permiten rehacer el
   * login pidiendo solo el captcha cuando caduca el JWT de 24 h. `clearAuthSession`
   * las conserva; se borran en logout voluntario, ban, reset/cambio de contraseña,
   * credenciales rechazadas y `clearAll`.
   */
  CREDENTIALS: 'kmcero.auth.credentials',
} as const;

const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const isWeb = Platform.OS === 'web';

export type InstallationMeta = {
  installationId: string;
  keyId: string;
  buildId: string;
  jkt: string;
  /** `true` si `x-dp` es t=4 (app-key) y cada petición exige PoP. */
  isPopT4: boolean;
};

export type StoredCredentials = {
  email: string;
  password: string;
};

function normalizeStoredCredentials(raw: unknown): StoredCredentials | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const email = typeof obj.email === 'string' ? obj.email.trim() : '';
  const password = typeof obj.password === 'string' ? obj.password : '';
  if (!email || !password) return null;
  return { email, password };
}

// Evita una lectura IPC al Keystore en cada petición.
const memCache = new Map<string, string | null>();

async function getItem(key: string): Promise<string | null> {
  if (memCache.has(key)) return memCache.get(key) ?? null;
  if (isWeb) return null;
  try {
    const val = await SecureStore.getItemAsync(key, STORE_OPTIONS);
    memCache.set(key, val);
    return val;
  } catch {
    return null;
  }
}

async function setItem(key: string, value: string | null): Promise<void> {
  memCache.set(key, value);
  if (isWeb) return;
  if (value === null) {
    await SecureStore.deleteItemAsync(key, STORE_OPTIONS).catch(() => undefined);
  } else {
    await SecureStore.setItemAsync(key, value, STORE_OPTIONS);
  }
}

async function getJson<T>(key: string): Promise<T | null> {
  const raw = await getItem(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export const secureStorage = {
  getJwt: () => getItem(KEYS.JWT),
  setJwt: (v: string | null) => setItem(KEYS.JWT, v),

  getRefreshToken: () => getItem(KEYS.REFRESH_TOKEN),
  setRefreshToken: (v: string | null) => setItem(KEYS.REFRESH_TOKEN, v),

  getHumanPass: () => getItem(KEYS.HUMAN_PASS),
  setHumanPass: (v: string | null) => setItem(KEYS.HUMAN_PASS, v),

  getDevicePass: () => getItem(KEYS.DEVICE_PASS),
  setDevicePass: (v: string | null) => setItem(KEYS.DEVICE_PASS, v),

  getInstallationMeta: () => getJson<InstallationMeta>(KEYS.INSTALLATION_META),
  setInstallationMeta: (v: InstallationMeta | null) =>
    setItem(KEYS.INSTALLATION_META, v ? JSON.stringify(v) : null),

  getUserJson: <T>() => getJson<T>(KEYS.USER_CACHE),
  setUserJson: (v: unknown | null) => setItem(KEYS.USER_CACHE, v ? JSON.stringify(v) : null),

  getUncertainPay: <T>() => getJson<T>(KEYS.UNCERTAIN_PAY),
  setUncertainPay: (v: unknown | null) => setItem(KEYS.UNCERTAIN_PAY, v ? JSON.stringify(v) : null),

  getTmOrderNumbers: async (): Promise<string[]> => {
    const raw = await getJson<unknown>(KEYS.TM_ORDER_NUMBERS);
    if (!Array.isArray(raw)) return [];
    return raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
  },
  setTmOrderNumbers: (v: string[] | null) =>
    setItem(KEYS.TM_ORDER_NUMBERS, v && v.length ? JSON.stringify(v) : null),

  getTmPendingResume: () => getItem(KEYS.TM_PENDING_RESUME),
  setTmPendingResume: (v: string | null) => setItem(KEYS.TM_PENDING_RESUME, v),

  getTmActivePay: <T>() => getJson<T>(KEYS.TM_ACTIVE_PAY),
  setTmActivePay: (v: unknown | null) => setItem(KEYS.TM_ACTIVE_PAY, v ? JSON.stringify(v) : null),

  getStoredCredentials: async (): Promise<StoredCredentials | null> =>
    normalizeStoredCredentials(await getJson<unknown>(KEYS.CREDENTIALS)),
  setStoredCredentials: (v: StoredCredentials | null) => {
    const normalized = normalizeStoredCredentials(v);
    return setItem(KEYS.CREDENTIALS, normalized ? JSON.stringify(normalized) : null);
  },
  clearStoredCredentials: () => setItem(KEYS.CREDENTIALS, null),

  /** Cierra la sesión de usuario; conserva x-dp, instalación y credenciales para relogin. */
  async clearAuthSession(): Promise<void> {
    await Promise.all([
      setItem(KEYS.JWT, null),
      setItem(KEYS.REFRESH_TOKEN, null),
      setItem(KEYS.HUMAN_PASS, null),
      setItem(KEYS.USER_CACHE, null),
      setItem(KEYS.UNCERTAIN_PAY, null),
      setItem(KEYS.TM_ORDER_NUMBERS, null),
      setItem(KEYS.TM_PENDING_RESUME, null),
      setItem(KEYS.TM_ACTIVE_PAY, null),
    ]);
  },

  async clearAll(): Promise<void> {
    await Promise.all(Object.values(KEYS).map((k) => setItem(k, null)));
  },
};

/** Payload JWT sin verificar firma (solo claims locales: exp, t, …). */
function decodeJwtPayload(jwt: string | null | undefined): Record<string, unknown> | null {
  if (!jwt) return null;
  try {
    const payloadB64 = jwt.split('.')[1];
    if (!payloadB64) return null;
    const json = JSON.parse(bytesToUtf8(base64UrlToBytes(payloadB64))) as unknown;
    return typeof json === 'object' && json !== null && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Lee el claim `exp` (epoch ms) de un JWT sin verificar la firma. */
export function decodeJwtExpMs(jwt: string | null | undefined): number | null {
  const json = decodeJwtPayload(jwt);
  return json && typeof json.exp === 'number' ? json.exp * 1000 : null;
}

/**
 * Claim `t` del device-pass (`x-dp`): `4` = app-key (exige PoP), `3` = app-hmac.
 * `null` si el JWT no se puede leer o no trae `t` numérico.
 */
export function decodeDevicePassType(jwt: string | null | undefined): number | null {
  const json = decodeJwtPayload(jwt);
  return json && typeof json.t === 'number' && Number.isFinite(json.t) ? json.t : null;
}

/** `true` si el JWT no existe o expira antes de `marginMs`. JWT sin `exp` se consideran vigentes. */
export function isJwtExpiring(jwt: string | null | undefined, marginMs = 0, now = Date.now()): boolean {
  if (!jwt) return true;
  const exp = decodeJwtExpMs(jwt);
  return exp !== null && now >= exp - marginMs;
}
