# 5. Implementación en Expo + React Native (Parte A: Núcleo, Red y Estado)

Esta implementación está diseñada para **Expo SDK 52/53+ con TypeScript**, **Development Build (`expo-dev-client`)**, **`expo-router`**, **`@tanstack/react-query`** y **`expo-secure-store`**.

> **Nota sobre Expo Go:** Para probar pantalla de login y catálogo en desarrollo contra un backend con `APP_INSTALLATION_MODE=off` (modo `app-hmac` o dev bypass), el código funciona incluso en Expo Go usando el fallback JavaScript. Sin embargo, para **Android Keystore EC P-256 (`app-key` `t=4`), TLS Pinning real y Foreground Service SSE** es obligatorio usar **Expo Prebuild + Development Build**.

---

## 5.1 Estructura de carpetas recomendada

```text
kmcero-mobile/
├── app.config.ts
├── eas.json
├── package.json
├── tsconfig.json
├── plugins/
│   └── withSecurityNetworkConfig.js     # Configura network_security_config + TLS pinning
├── modules/
│   └── kmcero-keystore/                 # Módulo nativo Expo (Kotlin + Swift) para Keystore EC P-256 y certificado APK
│       ├── expo-module.config.json
│       ├── index.ts
│       ├── android/...
│       └── ios/...
└── src/
    ├── app/                             # Rutas expo-router
    │   ├── _layout.tsx                  # Providers + Guards de auth, ban, email y force-update
    │   ├── (public)/
    │   │   ├── login.tsx
    │   │   ├── register.tsx
    │   │   └── forgot-password.tsx
    │   ├── (gates)/
    │   │   ├── verify-email.tsx
    │   │   ├── banned.tsx
    │   │   └── force-update.tsx
    │   ├── (tabs)/
    │   │   ├── _layout.tsx
    │   │   ├── index.tsx                # Catálogo / Shop
    │   │   ├── cart.tsx                 # Carrito + CartReservationJob + Checkout TM
    │   │   ├── orders.tsx               # Mis pedidos + QR / Poll TM
    │   │   └── profile.tsx              # Perfil, direcciones, subir avatar, logout
    │   ├── product/[id].tsx
    │   └── dispatcher/                  # Rol DISPATCHER (si se unifica o como sabor de build)
    │       └── index.tsx
    ├── components/
    │   ├── SvgCaptchaBox.tsx
    │   ├── HumanPassRenewModal.tsx
    │   └── OfflineBanner.tsx
    └── lib/
        ├── config/env.ts
        ├── storage/secureStorage.ts
        ├── crypto/
        │   ├── opaqueCrypto.ts          # SHA-256, HMAC-SHA256, w0 wrap/unwrap (100% compatible con lib/altcha/wrap.ts)
        │   └── altchaSolver.ts          # Solver PBKDF2/SHA-256 para GET sync
        ├── api/
        │   ├── errors.ts                # Errores tipados del backend
        │   ├── headers.ts               # UA híbrido oficial + Sec-Fetch-* anti-poison
        │   ├── metaStore.ts             # Descarga y caché en memoria de /api/client/meta + po[]
        │   ├── attestClient.ts          # Atestación app-key (t=4) y app-hmac (t=3)
        │   ├── httpClient.ts            # Fetch unificado con cola anti-carrera, PoP, backoff, offline
        │   └── graphqlClient.ts         # Cliente GraphQL + rewrite de ops[]
        ├── auth/AuthContext.tsx
        ├── query/queryClient.ts
        ├── notifications/
        │   ├── sseClient.ts
        │   └── pushManager.ts
        ├── telemetry/logger.ts
        └── i18n/index.ts
```

---

## 5.2 Dependencias (`package.json`), `app.config.ts` y `eas.json`

### `package.json` (dependencias principales)

```json
{
  "name": "kmcero-mobile",
  "version": "1.2.0",
  "main": "expo-router/entry",
  "scripts": {
    "start": "expo start --dev-client",
    "android": "expo run:android",
    "ios": "expo run:ios",
    "test": "jest",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@react-native-community/netinfo": "^11.4.1",
    "@sentry/react-native": "~6.10.0",
    "@tanstack/react-query": "^5.66.0",
    "expo": "~53.0.0",
    "expo-application": "~6.1.0",
    "expo-constants": "~17.1.0",
    "expo-crypto": "~14.1.0",
    "expo-dev-client": "~5.1.0",
    "expo-image": "~2.1.0",
    "expo-image-picker": "~16.1.0",
    "expo-linking": "~7.1.0",
    "expo-localization": "~16.1.0",
    "expo-notifications": "~0.31.0",
    "expo-router": "~5.0.0",
    "expo-secure-store": "~14.2.0",
    "expo-splash-screen": "~0.30.0",
    "expo-web-browser": "~14.1.0",
    "i18next": "^24.2.3",
    "react": "19.0.0",
    "react-i18next": "^15.4.1",
    "react-native": "0.79.0",
    "react-native-qrcode-svg": "^6.3.15",
    "react-native-safe-area-context": "5.4.0",
    "react-native-screens": "~4.10.0",
    "react-native-svg": "15.11.2"
  },
  "devDependencies": {
    "@testing-library/react-native": "^13.1.0",
    "@types/jest": "^29.5.14",
    "@types/react": "~19.0.10",
    "jest": "^29.7.0",
    "jest-expo": "~53.0.0",
    "msw": "^2.7.0",
    "typescript": "~5.8.3"
  }
}
```

### `app.config.ts`

```ts
import type { ConfigContext, ExpoConfig } from 'expo/config';

const APP_ENV = (process.env.APP_ENV ?? 'development') as
  | 'development'
  | 'preview'
  | 'production';

const IS_PROD = APP_ENV === 'production';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_PROD ? 'KM CERO' : `KM CERO (${APP_ENV})`,
  slug: 'kmcero-cliente',
  version: '1.2.0',
  orientation: 'portrait',
  scheme: 'kmcero',
  userInterfaceStyle: 'automatic',
  updates: {
    url: 'https://u.expo.dev/<TU_EAS_PROJECT_ID>',
    fallbackToCacheTimeout: 0,
  },
  runtimeVersion: {
    policy: 'appVersion',
  },
  ios: {
    bundleIdentifier: 'cu.cupet.isp.kmcerocliente',
    buildNumber: '10200',
    supportsTablet: true,
    associatedDomains: ['applinks:www.kmcero.cu', 'applinks:kmcero.cu'],
    infoPlist: {
      NSCameraUsageDescription:
        'Necesitamos acceso a la cámara para subir fotos de tu perfil o productos.',
      NSPhotoLibraryUsageDescription:
        'Necesitamos acceso a tu galería para seleccionar imágenes.',
    },
  },
  android: {
    package: 'cu.cupet.isp.kmcerocliente',
    versionCode: 10200,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#0F172A',
      // Sin `monochromeImage` a propósito: si se define, Android 13+ aplica
      // "iconos temáticos" (Material You) y repinta el icono con los colores
      // del sistema. El icono de notificaciones sigue usando la variante
      // monocroma porque expo-notifications la exige.
    },
    permissions: [
      'INTERNET',
      'ACCESS_NETWORK_STATE',
      'POST_NOTIFICATIONS',
      'FOREGROUND_SERVICE',
      'FOREGROUND_SERVICE_DATA_SYNC',
    ],
    intentFilters: [
      {
        action: 'VIEW',
        autoVerify: true,
        data: [
          { scheme: 'https', host: 'www.kmcero.cu', pathPrefix: '/product' },
          { scheme: 'https', host: 'www.kmcero.cu', pathPrefix: '/verificar-email' },
          { scheme: 'https', host: 'www.kmcero.cu', pathPrefix: '/orders' },
          { scheme: 'https', host: 'www.kmcero.cu', pathPrefix: '/checkout/transfermovil' },
        ],
        category: ['BROWSABLE', 'DEFAULT'],
      },
    ],
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    'expo-localization',
    [
      'expo-notifications',
      {
        icon: './assets/notification-icon.png',
        color: '#0EA5E9',
      },
    ],
    [
      'expo-image-picker',
      {
        photosPermission: 'Permite seleccionar fotos desde tu galería.',
      },
    ],
    ['./plugins/withSecurityNetworkConfig', { isProd: IS_PROD }],
  ],
  extra: {
    appEnv: APP_ENV,
    eas: {
      projectId: '<TU_EAS_PROJECT_ID>',
    },
  },
});
```

> **Advertencia sobre `EXPO_PUBLIC_*`:** Todo `process.env.EXPO_PUBLIC_*` se incrusta en texto claro dentro del bundle JS compilado. Nunca pongas `JWT_SECRET`, `DATABASE_URL`, claves S3 ni secretos de producción de Stripe/Transfermóvil en variables `EXPO_PUBLIC_*`.

### `eas.json`

```json
{
  "cli": {
    "version": ">= 15.0.0",
    "appVersionSource": "remote"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal",
      "channel": "development",
      "env": {
        "APP_ENV": "development",
        "EXPO_PUBLIC_API_BASE_URL": "http://10.0.2.2:3000",
        "EXPO_PUBLIC_APP_CHANNEL": "dev",
        "EXPO_PUBLIC_OFFICIAL_UA_TOKEN": "OFFICIAL_APP_UA_KMCERO",
        "EXPO_PUBLIC_POP_ORIGIN": "http://10.0.2.2:3000",
        "EXPO_PUBLIC_ENABLE_TLS_PINNING": "false"
      }
    },
    "preview": {
      "distribution": "internal",
      "channel": "preview",
      "android": {
        "buildType": "apk"
      },
      "env": {
        "APP_ENV": "preview",
        "EXPO_PUBLIC_API_BASE_URL": "https://staging.kmcero.cu",
        "EXPO_PUBLIC_APP_CHANNEL": "staging",
        "EXPO_PUBLIC_OFFICIAL_UA_TOKEN": "OFFICIAL_APP_UA_KMCERO",
        "EXPO_PUBLIC_POP_ORIGIN": "https://staging.kmcero.cu",
        "EXPO_PUBLIC_ENABLE_TLS_PINNING": "true"
      }
    },
    "production": {
      "autoIncrement": true,
      "channel": "production",
      "android": {
        "buildType": "apk"
      },
      "env": {
        "APP_ENV": "production",
        "EXPO_PUBLIC_API_BASE_URL": "https://www.kmcero.cu",
        "EXPO_PUBLIC_APP_CHANNEL": "direct",
        "EXPO_PUBLIC_OFFICIAL_UA_TOKEN": "OFFICIAL_APP_UA_KMCERO",
        "EXPO_PUBLIC_POP_ORIGIN": "https://www.kmcero.cu",
        "EXPO_PUBLIC_ENABLE_TLS_PINNING": "true"
      }
    }
  },
  "submit": {
    "production": {
      "android": {
        "serviceAccountKeyPath": "./secrets/google-play-sa.json",
        "track": "internal"
      },
      "ios": {
        "appleId": "<APPLE_ID_EMAIL>",
        "ascAppId": "<APP_STORE_CONNECT_ID>",
        "appleTeamId": "<APPLE_TEAM_ID>"
      }
    }
  }
}
```

---

## 5.3 Configuración de entorno y almacenamiento seguro

### `src/lib/config/env.ts`

```ts
import Constants from 'expo-constants';
import * as Application from 'expo-application';

const rawBaseUrl = (
  process.env.EXPO_PUBLIC_API_BASE_URL ?? 'https://www.kmcero.cu'
).replace(/\/+$/, '');

export const APP_ENV = {
  env: (process.env.APP_ENV ??
    Constants.expoConfig?.extra?.appEnv ??
    'production') as 'development' | 'preview' | 'production',
  apiBaseUrl: rawBaseUrl,
  popOrigin: (process.env.EXPO_PUBLIC_POP_ORIGIN ?? rawBaseUrl).replace(
    /\/+$/,
    '',
  ),
  officialUaToken:
    process.env.EXPO_PUBLIC_OFFICIAL_UA_TOKEN ?? 'OFFICIAL_APP_UA_KMCERO',
  appChannel: process.env.EXPO_PUBLIC_APP_CHANNEL ?? 'direct',
  packageId:
    Application.applicationId ?? 'cu.cupet.isp.kmcerocliente',
  versionName:
    Application.nativeApplicationVersion ??
    Constants.expoConfig?.version ??
    '1.2.0',
  versionCode: Number.parseInt(
    Application.nativeBuildVersion ?? '10200',
    10,
  ),
  // Mismo valor que lib/graphql/opaque-alias-transport.ts (ofuscación de transporte, no secreto).
  opaqueAliasTransportKey: 'a7Kq2Z0pR9mT4wX1nJ6bV3sD',
  sentryDsn: process.env.EXPO_PUBLIC_SENTRY_DSN ?? '',
  enableTlsPinning: process.env.EXPO_PUBLIC_ENABLE_TLS_PINNING === 'true',
  // Solo usar en entornos locales/pruebas si APP_ATTEST_DEV_BYPASS=on en el servidor.
  devBypassToken: process.env.EXPO_PUBLIC_DEV_BYPASS_TOKEN ?? '',
} as const;
```

### `src/lib/storage/secureStorage.ts`

```ts
import * as SecureStore from 'expo-secure-store';

const KEYS = {
  JWT: 'kmcero.auth.jwt',
  REFRESH_TOKEN: 'kmcero.auth.refresh_token', // [PROPUESTA]
  HUMAN_PASS: 'kmcero.auth.human_pass',
  DEVICE_PASS: 'kmcero.attest.device_pass',
  INSTALLATION_META: 'kmcero.attest.installation',
  USER_CACHE: 'kmcero.auth.user_cache',
} as const;

export type InstallationMeta = {
  installationId: string;
  keyId: string;
  buildId: string;
  jkt: string;
  isPopT4: boolean;
};

// Caché en memoria para evitar lecturas IPC repetidas al Keystore en cada request.
const memCache = new Map<string, string | null>();

async function getItem(key: string): Promise<string | null> {
  if (memCache.has(key)) return memCache.get(key) ?? null;
  try {
    const val = await SecureStore.getItemAsync(key, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
    memCache.set(key, val);
    return val;
  } catch {
    return null;
  }
}

async function setItem(key: string, value: string | null): Promise<void> {
  memCache.set(key, value);
  if (value === null) {
    await SecureStore.deleteItemAsync(key).catch(() => {});
  } else {
    await SecureStore.setItemAsync(key, value, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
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

  async getInstallationMeta(): Promise<InstallationMeta | null> {
    const raw = await getItem(KEYS.INSTALLATION_META);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as InstallationMeta;
    } catch {
      return null;
    }
  },
  setInstallationMeta: (v: InstallationMeta | null) =>
    setItem(KEYS.INSTALLATION_META, v ? JSON.stringify(v) : null),

  async getUserJson<T>(): Promise<T | null> {
    const raw = await getItem(KEYS.USER_CACHE);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  },
  setUserJson: (v: unknown | null) =>
    setItem(KEYS.USER_CACHE, v ? JSON.stringify(v) : null),

  async clearAuthSession(): Promise<void> {
    await Promise.all([
      setItem(KEYS.JWT, null),
      setItem(KEYS.REFRESH_TOKEN, null),
      setItem(KEYS.HUMAN_PASS, null),
      setItem(KEYS.USER_CACHE, null),
    ]);
  },

  async clearAll(): Promise<void> {
    await Promise.all(Object.values(KEYS).map((k) => setItem(k, null)));
  },
};
```

---

## 5.4 Criptografía portátil (`w0.`, SHA-256, HMAC, PBKDF2 ALTCHA) y Gestor de `meta`

### `src/lib/crypto/opaqueCrypto.ts`

Compatible bit a bit con `lib/altcha/wrap.ts` del servidor (soporta `w0.` sin requerir `crypto.subtle`).

```ts
import * as ExpoCrypto from 'expo-crypto';

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const H_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function rotr(n: number, x: number): number {
  return (x >>> n) | (x << (32 - n));
}

export function utf8ToBytes(str: string): Uint8Array {
  return textEncoder.encode(str);
}

export function bytesToUtf8(bytes: Uint8Array): string {
  return textDecoder.decode(bytes);
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(value: string): Uint8Array {
  const b64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

export function sha256Bytes(message: Uint8Array): Uint8Array {
  const bitLen = message.length * 8;
  const withOne = message.length + 1;
  const padLen = (withOne % 64 <= 56 ? 56 : 120) - (withOne % 64);
  const total = withOne + padLen + 8;
  const buf = new Uint8Array(total);
  buf.set(message);
  buf[message.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(total - 4, bitLen, false);

  const H = new Uint32Array(H_INIT);
  const w = new Uint32Array(64);
  for (let i = 0; i < total; i += 64) {
    for (let j = 0; j < 16; j++) w[j] = view.getUint32(i + j * 4, false);
    for (let j = 16; j < 64; j++) {
      const s0 = rotr(7, w[j - 15]!) ^ rotr(18, w[j - 15]!) ^ (w[j - 15]! >>> 3);
      const s1 = rotr(17, w[j - 2]!) ^ rotr(19, w[j - 2]!) ^ (w[j - 2]! >>> 10);
      w[j] = (w[j - 16]! + s0 + w[j - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H as unknown as number[];
    for (let j = 0; j < 64; j++) {
      const S1 = rotr(6, e!) ^ rotr(11, e!) ^ rotr(25, e!);
      const ch = (e! & f!) ^ (~e! & g!);
      const temp1 = (h! + S1 + ch + K[j]! + w[j]!) >>> 0;
      const S0 = rotr(2, a!) ^ rotr(13, a!) ^ rotr(22, a!);
      const maj = (a! & b!) ^ (a! & c!) ^ (b! & c!);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d! + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0]! + a!) >>> 0;
    H[1] = (H[1]! + b!) >>> 0;
    H[2] = (H[2]! + c!) >>> 0;
    H[3] = (H[3]! + d!) >>> 0;
    H[4] = (H[4]! + e!) >>> 0;
    H[5] = (H[5]! + f!) >>> 0;
    H[6] = (H[6]! + g!) >>> 0;
    H[7] = (H[7]! + h!) >>> 0;
  }

  const out = new Uint8Array(32);
  const outView = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) outView.setUint32(i * 4, H[i]!, false);
  return out;
}

export function hmacSha256Bytes(key: Uint8Array, data: Uint8Array): Uint8Array {
  const block = 64;
  const k = key.length > block ? sha256Bytes(key) : key;
  const keyBlock = new Uint8Array(block);
  keyBlock.set(k);
  const oKey = new Uint8Array(block);
  const iKey = new Uint8Array(block);
  for (let i = 0; i < block; i++) {
    oKey[i] = keyBlock[i]! ^ 0x5c;
    iKey[i] = keyBlock[i]! ^ 0x36;
  }
  const inner = new Uint8Array(block + data.length);
  inner.set(iKey);
  inner.set(data, block);
  const innerHash = sha256Bytes(inner);
  const outer = new Uint8Array(block + 32);
  outer.set(oKey);
  outer.set(innerHash, block);
  return sha256Bytes(outer);
}

export function pbkdf2Sha256(
  password: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  keyLength = 32,
): Uint8Array {
  const blocks = Math.ceil(keyLength / 32);
  const out = new Uint8Array(blocks * 32);
  const saltBlock = new Uint8Array(salt.length + 4);
  saltBlock.set(salt);
  for (let block = 1; block <= blocks; block++) {
    saltBlock[salt.length] = (block >>> 24) & 0xff;
    saltBlock[salt.length + 1] = (block >>> 16) & 0xff;
    saltBlock[salt.length + 2] = (block >>> 8) & 0xff;
    saltBlock[salt.length + 3] = block & 0xff;
    let u = hmacSha256Bytes(password, saltBlock);
    const t = new Uint8Array(u);
    for (let i = 1; i < iterations; i++) {
      u = hmacSha256Bytes(password, u);
      for (let j = 0; j < 32; j++) t[j] = t[j]! ^ u[j]!;
    }
    out.set(t, (block - 1) * 32);
  }
  return out.slice(0, keyLength);
}

function xorKeystream(keyMaterial: string, length: number, nonce: Uint8Array): Uint8Array {
  const out = new Uint8Array(length);
  const prefix = utf8ToBytes(`k0|${keyMaterial.trim()}|`);
  let offset = 0;
  let counter = 0;
  while (offset < length) {
    const block = new Uint8Array(prefix.length + nonce.length + 4);
    block.set(prefix, 0);
    block.set(nonce, prefix.length);
    const c = prefix.length + nonce.length;
    block[c] = (counter >>> 24) & 0xff;
    block[c + 1] = (counter >>> 16) & 0xff;
    block[c + 2] = (counter >>> 8) & 0xff;
    block[c + 3] = counter & 0xff;
    const digest = sha256Bytes(block);
    const n = Math.min(32, length - offset);
    out.set(digest.subarray(0, n), offset);
    offset += n;
    counter += 1;
  }
  return out;
}

export function wrapOpaqueW0(plaintext: string, keyMaterial: string): string {
  if (!keyMaterial?.trim()) throw new Error('wrap_missing_key');
  const plain = utf8ToBytes(plaintext);
  const nonce = ExpoCrypto.getRandomBytes(16);
  const keystream = xorKeystream(keyMaterial, plain.length, nonce);
  const cipher = new Uint8Array(plain.length);
  for (let i = 0; i < plain.length; i++) cipher[i] = plain[i]! ^ keystream[i]!;
  const packed = new Uint8Array(16 + cipher.length);
  packed.set(nonce, 0);
  packed.set(cipher, 16);
  return `w0.${toBase64Url(packed)}`;
}

export function unwrapOpaqueW0(wrapped: string, keyMaterial: string): string {
  if (!keyMaterial?.trim()) throw new Error('unwrap_missing_key');
  const raw = wrapped.trim();
  if (!raw.startsWith('w0.')) {
    throw new Error(`Formato opaco no soportado en móvil: ${raw.slice(0, 6)}`);
  }
  const packed = fromBase64Url(raw.slice(3));
  if (packed.length < 17) throw new Error('unwrap_truncated');
  const nonce = packed.slice(0, 16);
  const cipher = packed.slice(16);
  const keystream = xorKeystream(keyMaterial, cipher.length, nonce);
  const plain = new Uint8Array(cipher.length);
  for (let i = 0; i < cipher.length; i++) plain[i] = cipher[i]! ^ keystream[i]!;
  return bytesToUtf8(plain);
}

export function randomUrlSafeString(byteLen = 24): string {
  return toBase64Url(ExpoCrypto.getRandomBytes(byteLen));
}
```

### `src/lib/crypto/altchaSolver.ts`

```ts
import {
  bytesToHex,
  fromBase64Url,
  pbkdf2Sha256,
  utf8ToBytes,
  wrapOpaqueW0,
} from './opaqueCrypto';

type AltchaParameters = {
  algorithm: string;
  nonce: string;
  salt: string;
  keyPrefix: string;
  cost: number;
  keyLength?: number;
  counter?: number;
};

type FlatOrNestedChallenge =
  | {
      parameters: AltchaParameters;
      signature: string;
    }
  | {
      algorithm: string;
      challenge: string;
      maxnumber?: number;
      salt: string;
      signature: string;
    };

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Resuelve el challenge ALTCHA (PBKDF2/SHA-256) recibido de GET sync
 * y lo devuelve cifrado con w0 usando humanPass (listo para enviarse en `cx`).
 * Cede el hilo de UI cada 10 iteraciones para no congelar animaciones.
 */
export async function solveSyncChallengeToCx(
  challengePayload: FlatOrNestedChallenge,
  humanPass: string,
): Promise<string> {
  const startMs = Date.now();

  // Formato v2 de altcha-lib/frameworks/nextjs (PBKDF2 con parameters)
  if ('parameters' in challengePayload && challengePayload.parameters) {
    const params = challengePayload.parameters;
    const saltBytes = fromBase64Url(params.salt);
    const maxAttempts = Math.max(params.counter ?? 200, 300) + 100;
    const keyLength = params.keyLength ?? 32;

    for (let counter = 0; counter <= maxAttempts; counter++) {
      if (counter % 10 === 9) {
        await new Promise((r) => setTimeout(r, 0));
      }
      const pwd = utf8ToBytes(`${params.nonce}${counter}`);
      const dk = pbkdf2Sha256(pwd, saltBytes, params.cost, keyLength);
      const dkHex = bytesToHex(dk);
      if (dkHex.startsWith(params.keyPrefix)) {
        const rawJson = JSON.stringify({
          challenge: {
            parameters: params,
            signature: challengePayload.signature,
          },
          solution: {
            counter,
            derivedKey: dkHex,
            time: Date.now() - startMs,
          },
        });
        const b64 = btoa(rawJson);
        return wrapOpaqueW0(b64, humanPass);
      }
    }
    throw new Error('altcha_solution_not_found');
  }

  // Fallback si el servidor entrega formato plano SHA-256 clásico
  if ('challenge' in challengePayload && challengePayload.salt) {
    const max = challengePayload.maxnumber ?? 100_000;
    const target = challengePayload.challenge.toLowerCase();
    const { sha256Bytes } = await import('./opaqueCrypto');
    for (let n = 0; n <= max; n++) {
      if (n % 500 === 499) await new Promise((r) => setTimeout(r, 0));
      const hash = bytesToHex(sha256Bytes(utf8ToBytes(`${challengePayload.salt}${n}`)));
      if (hash === target) {
        const rawJson = JSON.stringify({
          algorithm: challengePayload.algorithm,
          challenge: challengePayload.challenge,
          number: n,
          salt: challengePayload.salt,
          signature: challengePayload.signature,
        });
        return wrapOpaqueW0(btoa(rawJson), humanPass);
      }
    }
  }

  throw new Error('altcha_unsupported_challenge_format');
}
```

---

## 5.5 Cabeceras oficiales anti-poison y gestor de `meta`

### `src/lib/api/headers.ts`

```ts
import { Platform } from 'react-native';
import { APP_ENV } from '../config/env';

/**
 * Construye una cadena User-Agent INMUTABLE durante toda la sesión.
 * Combina tokens de navegador Chromium + OFFICIAL_APP_UA para satisfacer simultáneamente:
 *  - classifyClient() === 'app'
 *  - nonWebFlowEvidence() === { suspect: false }
 *  - Filtro anti-OkHttp/Dart de middleware.ts
 */
export const OFFICIAL_USER_AGENT =
  Platform.OS === 'ios'
    ? `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1 ${APP_ENV.officialUaToken}/${APP_ENV.versionName}`
    : `Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 ${APP_ENV.officialUaToken}/${APP_ENV.versionName}`;

export function buildBaseBrowserHeaders(): Record<string, string> {
  const base: Record<string, string> = {
    'User-Agent': OFFICIAL_USER_AGENT,
    Accept: 'application/json',
    'Accept-Language': 'es-ES,es;q=0.9',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
  };

  if (Platform.OS !== 'ios') {
    base['sec-ch-ua'] = '"Chromium";v="124", "Not-A.Brand";v="99"';
    base['sec-ch-ua-mobile'] = '?1';
    base['sec-ch-ua-platform'] = '"Android"';
  }
  return base;
}
```

### `src/lib/api/metaStore.ts`

```ts
import { APP_ENV } from '../config/env';
import { unwrapOpaqueW0 } from '../crypto/opaqueCrypto';
import { buildBaseBrowserHeaders } from './headers';

export const OPAQUE_MUTATION_KINDS = [
  'login',
  'register',
  'addToCart',
  'createOrder',
] as const;
export type OpaqueMutationKey = (typeof OPAQUE_MUTATION_KINDS)[number];

export const CLIENT_PATH_KINDS = [
  'attestGet',
  'attestPost',
  'sync',
  'pay',
  'purchaseIntent',
  'humanPassRenew',
  'captcha',
  'loginRiskProbe',
  'meta',
  'graphql',
] as const;
export type ClientPathKind = (typeof CLIENT_PATH_KINDS)[number];

export const ATTEST_KEY_KINDS = [
  'signals',
  'app',
  'webProof',
  'nonce',
  'dp',
  'deviceHint',
  'type',
  'payload',
  'mac',
  'packageId',
  'certSha256',
  'bucket',
] as const;
export type AttestKeyKind = (typeof ATTEST_KEY_KINDS)[number];

const CANONICAL_OPS: Record<OpaqueMutationKey, string> = {
  login: 'x9f2a',
  register: 'x9f2b',
  addToCart: 'x3c8d',
  createOrder: 'x3c8e',
};

const CANONICAL_FULL_PATHS: Record<ClientPathKind, string> = {
  attestGet: '/api/client/attest',
  attestPost: '/api/client/attest',
  sync: '/api/client/sync',
  pay: '/api/client/pay',
  purchaseIntent: '/api/client/purchase-intent',
  humanPassRenew: '/api/human-pass/renew',
  captcha: '/api/captcha',
  loginRiskProbe: '/api/auth/login-risk-probe',
  meta: '/api/client/meta',
  graphql: '/api/graphql',
};

const CANONICAL_ATTEST_KEYS: Record<AttestKeyKind, string> = {
  signals: 's',
  app: 'a',
  webProof: 'w',
  nonce: 'nonce',
  dp: 'dp',
  deviceHint: 'deviceHint',
  type: 'type',
  payload: 'payload',
  mac: 'mac',
  packageId: 'packageId',
  certSha256: 'certSha256',
  bucket: 'b',
};

export type ClientMetaMap = {
  exp: number;
  ops: Record<OpaqueMutationKey, string>;
  paths: Record<ClientPathKind, string>;
  keys: Record<AttestKeyKind, string>;
  rotationActive: boolean;
  wv: string;
};

const SKEW_MS = 30_000;
let currentMeta: ClientMetaMap | null = null;
let inflightMeta: Promise<ClientMetaMap> | null = null;

function buildCanonicalMeta(): ClientMetaMap {
  return {
    exp: Date.now() + 30 * 60 * 1000,
    ops: { ...CANONICAL_OPS },
    paths: { ...CANONICAL_FULL_PATHS },
    keys: { ...CANONICAL_ATTEST_KEYS },
    rotationActive: false,
    wv: '',
  };
}

async function fetchMetaFromServer(): Promise<ClientMetaMap> {
  const res = await fetch(`${APP_ENV.apiBaseUrl}/api/client/meta`, {
    method: 'GET',
    headers: buildBaseBrowserHeaders(),
  });
  if (!res.ok) {
    throw new Error(`meta_http_${res.status}`);
  }
  const json = (await res.json()) as { p?: string };
  if (!json?.p) throw new Error('meta_empty');

  const plain = unwrapOpaqueW0(json.p, APP_ENV.opaqueAliasTransportKey);
  const parsed = JSON.parse(plain) as {
    exp?: number;
    ops?: string[];
    paths?: string[];
    po?: Array<number | string>;
    keys?: string[];
    wk?: string;
    wv?: string;
  };

  const ops = { ...CANONICAL_OPS };
  OPAQUE_MUTATION_KINDS.forEach((kind, i) => {
    const val = parsed.ops?.[i];
    if (typeof val === 'string' && val) ops[kind] = val;
  });

  const paths = { ...CANONICAL_FULL_PATHS };
  const rotationActive = Boolean(parsed.wk);

  if (rotationActive) {
    const po = parsed.po?.map((n) => Number(n));
    if (
      !parsed.paths ||
      !po ||
      parsed.paths.length !== CLIENT_PATH_KINDS.length ||
      po.length !== CLIENT_PATH_KINDS.length
    ) {
      throw new Error('meta_invalid_permutation');
    }
    CLIENT_PATH_KINDS.forEach((kind, idx) => {
      const slot = parsed.paths![po[idx]!]!;
      if (!slot) throw new Error('meta_missing_slot');
      paths[kind] = kind === 'meta' ? '/api/client/meta' : `/api/client/${slot}`;
    });
  }

  const keys = { ...CANONICAL_ATTEST_KEYS };
  ATTEST_KEY_KINDS.forEach((kind, i) => {
    const val = parsed.keys?.[i];
    if (typeof val === 'string' && val) keys[kind] = val;
  });

  const map: ClientMetaMap = {
    exp: typeof parsed.exp === 'number' ? parsed.exp : Date.now() + 30 * 60 * 1000,
    ops,
    paths,
    keys,
    rotationActive,
    wv: typeof parsed.wv === 'string' ? parsed.wv : '',
  };
  currentMeta = map;
  return map;
}

export const metaStore = {
  async ensureFresh(): Promise<ClientMetaMap> {
    if (currentMeta && Date.now() < currentMeta.exp - SKEW_MS) {
      return currentMeta;
    }
    if (!inflightMeta) {
      inflightMeta = fetchMetaFromServer().finally(() => {
        inflightMeta = null;
      });
    }
    try {
      return await inflightMeta;
    } catch (err) {
      if (currentMeta) return currentMeta;
      if (__DEV__) return buildCanonicalMeta();
      throw err;
    }
  },

  invalidate(): void {
    currentMeta = null;
  },

  async getPath(kind: ClientPathKind, query?: Record<string, string>): Promise<string> {
    const meta = await this.ensureFresh();
    let path = meta.paths[kind];
    if (query) {
      const qs = new URLSearchParams(query).toString();
      if (qs) path += `?${qs}`;
    }
    return path;
  },

  async getOpName(kind: OpaqueMutationKey): Promise<string> {
    const meta = await this.ensureFresh();
    return meta.ops[kind];
  },

  async getAttestKey(kind: AttestKeyKind): Promise<string> {
    const meta = await this.ensureFresh();
    return meta.keys[kind];
  },
};
```

---

## 5.6 Errores tipados, Cliente HTTP con cola anti-carrera y GraphQL

### `src/lib/api/errors.ts`

```ts
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    public readonly retryAfterSec?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class NetworkOfflineError extends ApiError {
  constructor() {
    super('Sin conexión a internet. Verifica tus datos móviles o Wi-Fi.', 0, 'OFFLINE');
    this.name = 'NetworkOfflineError';
  }
}

export class UnauthorizedError extends ApiError {
  constructor(message = 'Tu sesión expiró. Inicia sesión nuevamente.') {
    super(message, 401, 'UNAUTHENTICATED');
    this.name = 'UnauthorizedError';
  }
}

export class EmailNotVerifiedError extends ApiError {
  constructor(message = 'Debes verificar tu correo electrónico antes de continuar.') {
    super(message, 403, 'EMAIL_NOT_VERIFIED');
    this.name = 'EmailNotVerifiedError';
  }
}

export class BannedError extends ApiError {
  constructor(
    message: string,
    public readonly banReason?: string | null,
    public readonly permanent?: boolean,
    public readonly expiresAt?: string | null,
  ) {
    super(message, 403, 'ACCOUNT_BANNED');
    this.name = 'BannedError';
  }
}

export class OutOfSyncError extends ApiError {
  constructor(
    message = 'Es necesario refrescar la verificación de seguridad.',
    public readonly ref?: string,
  ) {
    super(message, 403, 'CLIENT_OUT_OF_SYNC');
    this.name = 'OutOfSyncError';
  }
}

export class CaptchaError extends ApiError {
  constructor(
    message: string,
    public readonly hint: 'wrong' | 'regenerate' = 'regenerate',
  ) {
    super(message, 400, 'BAD_USER_INPUT');
    this.name = 'CaptchaError';
  }
}

export class RateLimitError extends ApiError {
  constructor(retryAfterSec = 10) {
    super(
      `Demasiadas solicitudes. Intenta de nuevo en ${retryAfterSec} segundos.`,
      429,
      'RATE_LIMITED',
      retryAfterSec,
    );
    this.name = 'RateLimitError';
  }
}

export class ForceUpdateRequiredError extends ApiError {
  constructor(
    public readonly minVersionCode: number,
    public readonly updateUrl: string,
    message = 'Debes actualizar la aplicación para continuar.',
  ) {
    super(message, 426, 'FORCE_UPDATE_REQUIRED');
    this.name = 'ForceUpdateRequiredError';
  }
}
```

### `src/lib/api/attestClient.ts`

Gestiona la obtención de `x-dp` con preferencia por **`app-key` (`t=4` vía módulo nativo Keystore)** y fallback transparente a **`app-hmac` (`t=3`)** si el servidor tiene `APP_INSTALLATION_MODE=off` o estás probando en Expo Go.

```ts
import { APP_ENV } from '../config/env';
import {
  bytesToHex,
  hmacSha256Bytes,
  toBase64Url,
  utf8ToBytes,
} from '../crypto/opaqueCrypto';
import { secureStorage } from '../storage/secureStorage';
import { buildBaseBrowserHeaders } from './headers';
import { metaStore } from './metaStore';
// Módulo nativo creado en el capítulo 04-implementacion-expo-pantallas-y-nativos.md
import { KmceroKeystore } from '../../../modules/kmcero-keystore';

// En producción usa app-key (t=4) con bootstrap kid inyectado desde build nativo/remote;
// este placeholder ilustra únicamente el fallback de dev/legacy.
const DEV_HMAC_FALLBACK = process.env.EXPO_PUBLIC_DEV_APP_HMAC ?? '';

function decodeJwtExpMs(jwtToken: string): number | null {
  try {
    const [, payloadB64] = jwtToken.split('.');
    if (!payloadB64) return null;
    const b64 = payloadB64.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const json = JSON.parse(atob(b64 + pad)) as { exp?: number };
    return typeof json.exp === 'number' ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

let inflightAttest: Promise<string> | null = null;

export async function ensureFreshDevicePass(forceRefresh = false): Promise<string> {
  if (!forceRefresh) {
    const existing = await secureStorage.getDevicePass();
    const expMs = existing ? decodeJwtExpMs(existing) : null;
    // Renovar 120 s antes de expirar
    if (existing && expMs && Date.now() < expMs - 120_000) {
      return existing;
    }
  }

  // Cola anti-carrera: si 5 queries arrancan a la vez, solo 1 llama a attest
  if (!inflightAttest) {
    inflightAttest = performAttestation().finally(() => {
      inflightAttest = null;
    });
  }
  return inflightAttest;
}

async function performAttestation(): Promise<string> {
  // Dev bypass explícito para entornos locales/despachadores cuando el server tiene APP_ATTEST_DEV_BYPASS=on
  if (APP_ENV.devBypassToken) {
    const getPath = await metaStore.getPath('attestGet');
    const res = await fetch(`${APP_ENV.apiBaseUrl}${getPath}`, {
      method: 'GET',
      headers: {
        ...buildBaseBrowserHeaders(),
        'X-App-Attest-Bypass': APP_ENV.devBypassToken,
      },
    });
    if (res.ok) {
      const json = (await res.json()) as Record<string, string>;
      const dpKey = await metaStore.getAttestKey('dp');
      const dp = json.dp ?? json[dpKey];
      if (dp) {
        await secureStorage.setDevicePass(dp);
        await secureStorage.setInstallationMeta(null);
        return dp;
      }
    }
  }

  // 1. Solicitar challenge fresco (con reintento 404 por rotación de meta)
  let getPath = await metaStore.getPath('attestGet');
  let challengeRes = await fetch(`${APP_ENV.apiBaseUrl}${getPath}`, {
    method: 'GET',
    headers: buildBaseBrowserHeaders(),
  });
  if (challengeRes.status === 404) {
    metaStore.invalidate();
    getPath = await metaStore.getPath('attestGet');
    challengeRes = await fetch(`${APP_ENV.apiBaseUrl}${getPath}`, {
      method: 'GET',
      headers: buildBaseBrowserHeaders(),
    });
  }
  if (!challengeRes.ok) {
    throw new Error(`attest_get_failed_${challengeRes.status}`);
  }

  const challengeJson = (await challengeRes.json()) as Record<string, unknown>;
  const kNonce = await metaStore.getAttestKey('nonce');
  const kApp = await metaStore.getAttestKey('app');
  const kType = await metaStore.getAttestKey('type');
  const kPayload = await metaStore.getAttestKey('payload');
  const kPkg = await metaStore.getAttestKey('packageId');
  const kCert = await metaStore.getAttestKey('certSha256');
  const kMac = await metaStore.getAttestKey('mac');
  const kDp = await metaStore.getAttestKey('dp');

  const nonce = String(challengeJson[kNonce] ?? challengeJson.nonce ?? '');
  const purpose = String(challengeJson.purpose ?? 'legacy-app-hmac');
  if (!nonce) throw new Error('attest_missing_nonce');

  const certSha256 = (await KmceroKeystore.getSigningCertSha256Hex()).toLowerCase();
  const postPath = await metaStore.getPath('attestPost');

  // 2A. Flujo Fase 2 (app-key t=4 con Android Keystore EC P-256)
  if (purpose === 'installation-enrollment' && KmceroKeystore.isNativeAvailable()) {
    const hmacKids = Array.isArray(challengeJson.hmacKids)
      ? (challengeJson.hmacKids as string[])
      : ['legacy'];
    const { kid, secret } = KmceroKeystore.pickBootstrapCredential(hmacKids);
    const keyInfo = await KmceroKeystore.ensureSigningKey();

    const enrollCanonical = [
      'KM-CERO-ENROLL/1',
      nonce,
      APP_ENV.packageId,
      certSha256,
      String(APP_ENV.versionCode),
      APP_ENV.appChannel,
      keyInfo.jkt,
    ].join('\n');

    const registrationSignature = await KmceroKeystore.signBase64Url(
      utf8ToBytes(enrollCanonical),
    );
    const { sha256Bytes } = await import('../crypto/opaqueCrypto');
    const enrollHash = toBase64Url(sha256Bytes(utf8ToBytes(enrollCanonical)));
    const bootstrapCanonical = [
      'KM-CERO-BOOTSTRAP/1',
      kid,
      enrollHash,
      registrationSignature,
    ].join('\n');
    const mac = toBase64Url(
      hmacSha256Bytes(utf8ToBytes(secret), utf8ToBytes(bootstrapCanonical)),
    );

    const body = {
      [kApp]: {
        [kType]: 'app-key',
        [kPayload]: {
          mode: 'register',
          [kNonce]: nonce,
          [kPkg]: APP_ENV.packageId,
          [kCert]: certSha256,
          versionCode: APP_ENV.versionCode,
          versionName: APP_ENV.versionName,
          channel: APP_ENV.appChannel,
          publicKeySpki: keyInfo.publicKeySpkiB64Url,
          jkt: keyInfo.jkt,
          registrationSignature,
          bootstrap: { kid, mac },
        },
      },
    };

    const postRes = await fetch(`${APP_ENV.apiBaseUrl}${postPath}`, {
      method: 'POST',
      headers: {
        ...buildBaseBrowserHeaders(),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!postRes.ok) throw new Error(`attest_post_key_failed_${postRes.status}`);

    const out = (await postRes.json()) as Record<string, string>;
    const dp = out[kDp] ?? out.dp;
    if (!dp) throw new Error('attest_empty_dp');

    await secureStorage.setDevicePass(dp);
    await secureStorage.setInstallationMeta({
      installationId: out.installationId ?? '',
      keyId: out.keyId ?? '',
      buildId: out.buildId ?? '',
      jkt: out.jkt ?? keyInfo.jkt,
      isPopT4: true,
    });
    return dp;
  }

  // 2B. Flujo Legacy app-hmac (t=3) cuando APP_INSTALLATION_MODE=off
  const hmacSecret = KmceroKeystore.getLegacyHmacSecret() || DEV_HMAC_FALLBACK;
  if (!hmacSecret) {
    throw new Error('legacy_hmac_secret_unavailable');
  }
  const macHex = bytesToHex(
    hmacSha256Bytes(
      utf8ToBytes(hmacSecret),
      utf8ToBytes(`${nonce}.${APP_ENV.packageId}.${certSha256}`),
    ),
  );

  const legacyBody = {
    [kApp]: {
      [kType]: 'app-hmac',
      [kPayload]: {
        [kNonce]: nonce,
        [kPkg]: APP_ENV.packageId,
        [kCert]: certSha256,
        [kMac]: macHex,
      },
    },
  };

  const legacyRes = await fetch(`${APP_ENV.apiBaseUrl}${postPath}`, {
    method: 'POST',
    headers: {
      ...buildBaseBrowserHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(legacyBody),
  });
  if (!legacyRes.ok) throw new Error(`attest_post_hmac_failed_${legacyRes.status}`);

  const legacyOut = (await legacyRes.json()) as Record<string, string>;
  const dp = legacyOut[kDp] ?? legacyOut.dp;
  if (!dp) throw new Error('attest_empty_dp');

  await secureStorage.setDevicePass(dp);
  await secureStorage.setInstallationMeta(null);
  return dp;
}
```

### `src/lib/api/httpClient.ts`

Incluye: inyección automática de cabeceras, PoP `t=4` por petición, **cola anti-carrera** para renovación de `x-dp` y futuro refresh token, reintento tras `404` de rotación de `meta`, backoff exponencial en `429`/`503`, timeouts y chequeo de conectividad offline.

```ts
import NetInfo from '@react-native-community/netinfo';
import { APP_ENV } from '../config/env';
import {
  randomUrlSafeString,
  sha256Bytes,
  toBase64Url,
  utf8ToBytes,
} from '../crypto/opaqueCrypto';
import { secureStorage } from '../storage/secureStorage';
import { ensureFreshDevicePass } from './attestClient';
import {
  ApiError,
  NetworkOfflineError,
  RateLimitError,
  UnauthorizedError,
} from './errors';
import { buildBaseBrowserHeaders } from './headers';
import { metaStore, type ClientPathKind } from './metaStore';
import { KmceroKeystore } from '../../../modules/kmcero-keystore';

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Si se indica `pathKind`, resuelve automáticamente el slot rotativo de `/api/client/meta`. */
  pathKind?: ClientPathKind;
  /** Ruta fija (ej. `/api/transfermovil/status`) si `pathKind` no aplica. */
  path?: string;
  query?: Record<string, string>;
  bodyBytes?: Uint8Array | string | FormData;
  contentType?: string;
  headers?: Record<string, string>;
  withAuth?: boolean;
  withDevicePass?: boolean;
  withHumanPass?: boolean;
  timeoutMs?: number;
  maxRetries?: number;
};

let onUnauthorizedCallback: (() => void) | null = null;
export function setUnauthorizedHandler(cb: () => void) {
  onUnauthorizedCallback = cb;
}

// Cola anti-carrera para futuro endpoint [PROPUESTA] POST /api/auth/refresh
let inflightJwtRefresh: Promise<string | null> | null = null;
async function tryRefreshJwt(): Promise<string | null> {
  const refreshToken = await secureStorage.getRefreshToken();
  if (!refreshToken) return null; // Backend actual solo emite JWT 24h sin refresh token
  if (!inflightJwtRefresh) {
    inflightJwtRefresh = (async () => {
      try {
        const res = await fetch(`${APP_ENV.apiBaseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: {
            ...buildBaseBrowserHeaders(),
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          token?: string;
          refreshToken?: string;
        };
        if (!data.token) return null;
        await secureStorage.setJwt(data.token);
        if (data.refreshToken) {
          await secureStorage.setRefreshToken(data.refreshToken);
        }
        return data.token;
      } catch {
        return null;
      }
    })().finally(() => {
      inflightJwtRefresh = null;
    });
  }
  return inflightJwtRefresh;
}

function canonicalizePathAndQuery(pathWithQuery: string): string {
  const [pathname, rawSearch] = pathWithQuery.split('?');
  if (!rawSearch) return pathname!;
  const pairs = Array.from(new URLSearchParams(rawSearch).entries()).sort((a, b) =>
    a[0] === b[0] ? a[1].localeCompare(b[1]) : a[0].localeCompare(b[0]),
  );
  const enc = (s: string) =>
    encodeURIComponent(s).replace(
      /[!'()*]/g,
      (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
    );
  const qs = pairs.map(([k, v]) => `${enc(k)}=${enc(v)}`).join('&');
  return qs ? `${pathname}?${qs}` : pathname!;
}

async function buildPopHeaders(args: {
  method: string;
  pathWithQuery: string;
  contentType: string;
  bodyRaw: Uint8Array;
  dp: string;
}): Promise<Record<string, string>> {
  const inst = await secureStorage.getInstallationMeta();
  if (!inst?.isPopT4 || !KmceroKeystore.isNativeAvailable()) return {};

  const ts = String(Math.floor(Date.now() / 1000));
  const nonce = randomUrlSafeString(18); // >= 24 chars base64url
  const bodySha256 = toBase64Url(sha256Bytes(args.bodyRaw));
  const dpSha256 = toBase64Url(sha256Bytes(utf8ToBytes(args.dp)));
  const canonical = [
    'KM-CERO-POP/1',
    args.method.toUpperCase(),
    APP_ENV.popOrigin,
    canonicalizePathAndQuery(args.pathWithQuery),
    args.contentType.toLowerCase().split(';')[0]!.trim(),
    bodySha256,
    ts,
    nonce,
    dpSha256,
  ].join('\n');

  const proof = await KmceroKeystore.signBase64Url(utf8ToBytes(canonical));
  return {
    'x-dp-ts': ts,
    'x-dp-nonce': nonce,
    'x-dp-content-sha256': bodySha256,
    'x-dp-proof': proof,
  };
}

export async function apiRequest(opts: RequestOptions): Promise<Response> {
  const net = await NetInfo.fetch();
  if (net.isConnected === false) {
    throw new NetworkOfflineError();
  }

  const method = opts.method ?? 'GET';
  const timeoutMs = opts.timeoutMs ?? 15_000;
  const maxRetries = opts.maxRetries ?? 2;

  let slotRetried = false;
  let dpRetried = false;
  let jwtRetried = false;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const pathWithQuery = opts.pathKind
      ? await metaStore.getPath(opts.pathKind, opts.query)
      : (() => {
          const base = opts.path ?? '/';
          if (!opts.query) return base;
          const qs = new URLSearchParams(opts.query).toString();
          return qs ? `${base}?${qs}` : base;
        })();

    const headers: Record<string, string> = {
      ...buildBaseBrowserHeaders(),
      ...(opts.headers ?? {}),
    };

    const isFormData =
      typeof FormData !== 'undefined' && opts.bodyBytes instanceof FormData;
    const contentType =
      opts.contentType ??
      (isFormData
        ? ''
        : typeof opts.bodyBytes === 'string' || opts.bodyBytes instanceof Uint8Array
          ? 'application/json'
          : '');
    if (contentType) headers['Content-Type'] = contentType;

    if (opts.withAuth) {
      const jwt = await secureStorage.getJwt();
      if (jwt) headers.Authorization = `Bearer ${jwt}`;
    }
    if (opts.withHumanPass) {
      const cs = await secureStorage.getHumanPass();
      if (cs) headers['x-cs'] = cs;
    }

    let dp = '';
    if (opts.withDevicePass !== false) {
      dp = await ensureFreshDevicePass(false);
      headers['x-dp'] = dp;
    }

    const bodyForHash =
      typeof opts.bodyBytes === 'string'
        ? utf8ToBytes(opts.bodyBytes)
        : opts.bodyBytes instanceof Uint8Array
          ? opts.bodyBytes
          : new Uint8Array(0);

    if (dp && !isFormData) {
      const popHeaders = await buildPopHeaders({
        method,
        pathWithQuery,
        contentType,
        bodyRaw: bodyForHash,
        dp,
      });
      Object.assign(headers, popHeaders);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let res: Response;
    try {
      res = await fetch(`${APP_ENV.apiBaseUrl}${pathWithQuery}`, {
        method,
        headers,
        body: opts.bodyBytes as BodyInit | undefined,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timer);
      if (attempt < maxRetries) {
        const waitMs = 400 * 2 ** attempt + Math.floor(Math.random() * 200);
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      throw new ApiError(
        err instanceof Error && err.name === 'AbortError'
          ? 'Tiempo de espera agotado al conectar con KM CERO.'
          : 'Error de red al conectar con el servidor.',
        0,
        'NETWORK_ERROR',
      );
    } finally {
      clearTimeout(timer);
    }

    // Caso 1: Slot rotado (404 en /api/client/{slot}) -> refrescar meta 1 vez
    if (res.status === 404 && opts.pathKind && !slotRetried) {
      slotRetried = true;
      metaStore.invalidate();
      continue;
    }

    // Caso 2: 403 con cuerpo vacío cuando PoP / x-dp venció o cambió IP/reloj -> re-atestar 1 vez
    if (res.status === 403 && !dpRetried && opts.withDevicePass !== false) {
      const cloned = res.clone();
      const text = await cloned.text().catch(() => '');
      if (!text.trim()) {
        dpRetried = true;
        await ensureFreshDevicePass(true);
        continue;
      }
      return res;
    }

    // Caso 3: 401 -> intentar futuro refresh token o notificar sesión expirada
    if (res.status === 401 && opts.withAuth && !jwtRetried) {
      jwtRetried = true;
      const newJwt = await tryRefreshJwt();
      if (newJwt) continue;
      onUnauthorizedCallback?.();
      throw new UnauthorizedError();
    }

    // Caso 4: 429 o 503 transitorio -> backoff respetando Retry-After (solo en GET o idempotentes)
    if (res.status === 429) {
      const retrySec = Number.parseInt(res.headers.get('retry-after') ?? '5', 10) || 5;
      if (method === 'GET' && attempt < maxRetries && retrySec <= 15) {
        await new Promise((r) => setTimeout(r, retrySec * 1000));
        continue;
      }
      throw new RateLimitError(retrySec);
    }

    if ((res.status === 502 || res.status === 503 || res.status === 504) && method === 'GET' && attempt < maxRetries) {
      const waitMs = 600 * 2 ** attempt;
      await new Promise((r) => setTimeout(r, waitMs));
      continue;
    }

    return res;
  }

  throw new ApiError('No se pudo completar la solicitud.', 500);
}
```

### `src/lib/api/graphqlClient.ts`

```ts
import { unwrapOpaqueW0, wrapOpaqueW0 } from '../crypto/opaqueCrypto';
import { secureStorage } from '../storage/secureStorage';
import {
  ApiError,
  BannedError,
  CaptchaError,
  EmailNotVerifiedError,
  OutOfSyncError,
  UnauthorizedError,
} from './errors';
import { apiRequest } from './httpClient';
import { metaStore, type OpaqueMutationKey } from './metaStore';

type GraphQLErrorItem = {
  message: string;
  extensions?: {
    code?: string;
    captchaHint?: 'wrong' | 'regenerate';
    banReason?: string | null;
    permanent?: boolean;
    expiresAt?: string | null;
    ref?: string;
  };
};

type GraphQLResponse<T> = {
  data?: T;
  errors?: GraphQLErrorItem[];
};

function mapGraphQLErrors(errors: GraphQLErrorItem[]): never {
  const first = errors[0]!;
  const code = first.extensions?.code;

  if (code === 'UNAUTHENTICATED') {
    throw new UnauthorizedError(first.message);
  }
  if (code === 'ACCOUNT_BANNED') {
    throw new BannedError(
      first.message,
      first.extensions?.banReason,
      first.extensions?.permanent,
      first.extensions?.expiresAt,
    );
  }
  if (code === 'CLIENT_OUT_OF_SYNC') {
    throw new OutOfSyncError(first.message, first.extensions?.ref);
  }
  if (code === 'FORBIDDEN' && first.message.toLowerCase().includes('verificar tu correo')) {
    throw new EmailNotVerifiedError(first.message);
  }
  if (first.extensions?.captchaHint) {
    throw new CaptchaError(first.message, first.extensions.captchaHint);
  }
  throw new ApiError(first.message || 'Error en la operación.', 400, code);
}

export async function graphqlRequest<TData, TVars = Record<string, unknown>>(args: {
  query: string;
  variables?: TVars;
  withAuth?: boolean;
  withHumanPass?: boolean;
  timeoutMs?: number;
}): Promise<TData> {
  const res = await apiRequest({
    method: 'POST',
    pathKind: 'graphql',
    bodyBytes: JSON.stringify({ query: args.query, variables: args.variables ?? {} }),
    withAuth: args.withAuth ?? true,
    withDevicePass: true,
    withHumanPass: args.withHumanPass ?? false,
    timeoutMs: args.timeoutMs ?? 15_000,
  });

  if (!res.ok) {
    throw new ApiError(`GraphQL HTTP ${res.status}`, res.status);
  }

  const json = (await res.json()) as GraphQLResponse<TData>;
  if (json.errors && json.errors.length > 0) {
    mapGraphQLErrors(json.errors);
  }
  if (!json.data) {
    throw new ApiError('Respuesta GraphQL vacía.', 500);
  }
  return json.data;
}

/**
 * Ejecuta una mutación opaca (login, register, addToCart, createOrder):
 * 1. Resuelve el nombre dinámico en `meta.ops[]`.
 * 2. Cifra el payload con `w0` usando `keyOverride` (captchaId) o `x-cs`.
 * 3. Descifra el `{ p }` de respuesta con la misma clave.
 */
export async function opaqueMutation<TInput, TResult>(args: {
  kind: OpaqueMutationKey;
  payload: TInput;
  keyOverride?: string;
  withAuth?: boolean;
}): Promise<TResult> {
  const key = args.keyOverride ?? (await secureStorage.getHumanPass());
  if (!key) {
    throw new OutOfSyncError('Falta credencial humanPass (x-cs).');
  }

  const opField = await metaStore.getOpName(args.kind);
  const pEncrypted = wrapOpaqueW0(JSON.stringify(args.payload), key);
  const query = `mutation ($e: OpaqueEnvelopeInput!) { res: ${opField}(e: $e) { p } }`;

  const data = await graphqlRequest<{ res: { p: string } }>({
    query,
    variables: { e: { p: pEncrypted, k: key } },
    withAuth: args.withAuth ?? (args.kind !== 'login' && args.kind !== 'register'),
    withHumanPass: !args.keyOverride,
  });

  const decrypted = unwrapOpaqueW0(data.res.p, key);
  return JSON.parse(decrypted) as TResult;
}
```

---

## 5.7 AuthContext, TanStack Query, Expo Router protegido, i18n y Logger

### `src/lib/auth/AuthContext.tsx`

```tsx
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiRequest, setUnauthorizedHandler } from '../api/httpClient';
import { graphqlRequest, opaqueMutation } from '../api/graphqlClient';
import { BannedError } from '../api/errors';
import { secureStorage } from '../storage/secureStorage';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: 'BUYER' | 'SELLER' | 'DISPATCHER' | 'ADMIN' | 'SUPPORT' | 'COMERCIAL';
  avatar?: string | null;
  emailVerified: boolean;
};

type AuthStatus = 'loading' | 'unauthenticated' | 'authenticated' | 'banned';

type AuthContextValue = {
  status: AuthStatus;
  user: AuthUser | null;
  banInfo: { reason?: string | null; permanent?: boolean; expiresAt?: string | null } | null;
  login: (params: {
    email: string;
    password: string;
    svgCaptchaId: string;
    svgCaptchaAnswer: string;
  }) => Promise<void>;
  register: (params: {
    email: string;
    password: string;
    name: string;
    svgCaptchaId: string;
    svgCaptchaAnswer: string;
  }) => Promise<void>;
  loginWithGoogle: (idToken: string, mode?: 'login' | 'register') => Promise<void>;
  renewHumanPass: (svgCaptchaId: string, svgCaptchaAnswer: string) => Promise<void>;
  refreshMe: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

const ME_QUERY = `query Me { me { id email name role avatar emailVerified } }`;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [banInfo, setBanInfo] = useState<AuthContextValue['banInfo']>(null);

  const handleForcedLogout = useCallback(async () => {
    await secureStorage.clearAuthSession();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      void handleForcedLogout();
    });
  }, [handleForcedLogout]);

  const refreshMe = useCallback(async () => {
    const data = await graphqlRequest<{ me: AuthUser | null }>({
      query: ME_QUERY,
      withAuth: true,
    });
    if (!data.me) {
      await handleForcedLogout();
      return;
    }
    await secureStorage.setUserJson(data.me);
    setUser(data.me);
    setStatus('authenticated');
  }, [handleForcedLogout]);

  useEffect(() => {
    (async () => {
      const jwt = await secureStorage.getJwt();
      if (!jwt) {
        setStatus('unauthenticated');
        return;
      }
      const cachedUser = await secureStorage.getUserJson<AuthUser>();
      if (cachedUser) {
        setUser(cachedUser);
        setStatus('authenticated');
      }
      try {
        await refreshMe();
      } catch (err) {
        if (err instanceof BannedError) {
          await secureStorage.clearAuthSession();
          setBanInfo({
            reason: err.banReason,
            permanent: err.permanent,
            expiresAt: err.expiresAt,
          });
          setStatus('banned');
          return;
        }
        // Si falló por offline mantenemos la caché; si fue 401 ya disparó handleForcedLogout
        if (!cachedUser) setStatus('unauthenticated');
      }
    })();
  }, [refreshMe]);

  const persistSession = async (res: {
    token: string;
    humanPass: string;
    user: AuthUser;
  }) => {
    await Promise.all([
      secureStorage.setJwt(res.token),
      secureStorage.setHumanPass(res.humanPass),
      secureStorage.setUserJson(res.user),
    ]);
    setBanInfo(null);
    setUser(res.user);
    setStatus('authenticated');
  };

  const login: AuthContextValue['login'] = async (params) => {
    try {
      const out = await opaqueMutation<
        typeof params & { mobile: boolean },
        { token: string; humanPass: string; user: AuthUser }
      >({
        kind: 'login',
        payload: { ...params, mobile: true },
        keyOverride: params.svgCaptchaId.trim() || `m:${params.email.trim().toLowerCase()}`,
        withAuth: false,
      });
      await persistSession(out);
    } catch (err) {
      if (err instanceof BannedError) {
        setBanInfo({
          reason: err.banReason,
          permanent: err.permanent,
          expiresAt: err.expiresAt,
        });
        setStatus('banned');
      }
      throw err;
    }
  };

  const register: AuthContextValue['register'] = async (params) => {
    const out = await opaqueMutation<
      typeof params & { role: 'BUYER'; mobile: boolean },
      { token: string; humanPass: string; user: AuthUser }
    >({
      kind: 'register',
      payload: { ...params, role: 'BUYER', mobile: true },
      keyOverride: params.svgCaptchaId.trim() || `m:${params.email.trim().toLowerCase()}`,
      withAuth: false,
    });
    await persistSession(out);
  };

  const loginWithGoogle: AuthContextValue['loginWithGoogle'] = async (
    idToken,
    mode = 'login',
  ) => {
    const res = await apiRequest({
      method: 'POST',
      path: '/api/auth/google',
      bodyBytes: JSON.stringify({ credential: idToken, mode }),
      withAuth: false,
      withDevicePass: true,
    });
    const json = (await res.json()) as {
      token?: string;
      humanPass?: string;
      user?: AuthUser;
      error?: string;
      code?: string;
      banReason?: string;
      permanent?: boolean;
      expiresAt?: string;
    };
    if (!res.ok || !json.token || !json.humanPass || !json.user) {
      if (json.code === 'ACCOUNT_BANNED') {
        setBanInfo({
          reason: json.banReason,
          permanent: json.permanent,
          expiresAt: json.expiresAt,
        });
        setStatus('banned');
        throw new BannedError(
          json.error || 'Cuenta suspendida.',
          json.banReason,
          json.permanent,
          json.expiresAt,
        );
      }
      throw new Error(json.error || `google_auth_${res.status}`);
    }
    await persistSession({
      token: json.token,
      humanPass: json.humanPass,
      user: json.user,
    });
  };

  const renewHumanPass = async (svgCaptchaId: string, svgCaptchaAnswer: string) => {
    const res = await apiRequest({
      method: 'POST',
      pathKind: 'humanPassRenew',
      bodyBytes: JSON.stringify({ svgCaptchaId, svgCaptchaAnswer }),
      withAuth: true,
      withDevicePass: true,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error || `renew_hp_${res.status}`);
    }
    const { humanPass } = (await res.json()) as { humanPass: string };
    await secureStorage.setHumanPass(humanPass);
  };

  const logout = async () => {
    // Importante: notificar al backend para ejecutar noteLogout(userId) y evitar
    // penalización de HUMAN_PASS_RELOGIN_DECAY si el teléfono cambia de cuenta.
    await apiRequest({
      method: 'DELETE',
      path: '/api/auth/session',
      withAuth: true,
      withDevicePass: false,
    }).catch(() => {});
    await handleForcedLogout();
  };

  return (
    <AuthContext.Provider
      value={{
        status,
        user,
        banInfo,
        login,
        register,
        loginWithGoogle,
        renewHumanPass,
        refreshMe,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
```

### `src/lib/query/queryClient.ts`

```ts
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import {
  focusManager,
  onlineManager,
  QueryClient,
} from '@tanstack/react-query';
import {
  BannedError,
  EmailNotVerifiedError,
  RateLimitError,
  UnauthorizedError,
} from '../api/errors';

onlineManager.setEventListener((setOnline) =>
  NetInfo.addEventListener((state) => {
    setOnline(Boolean(state.isConnected));
  }),
);

focusManager.setEventListener((handleFocus) => {
  const sub = AppState.addEventListener('change', (state) => {
    handleFocus(state === 'active');
  });
  return () => sub.remove();
});

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: (failureCount, error) => {
        if (
          error instanceof UnauthorizedError ||
          error instanceof BannedError ||
          error instanceof EmailNotVerifiedError ||
          error instanceof RateLimitError
        ) {
          return false;
        }
        return failureCount < 2;
      },
    },
    mutations: {
      retry: false,
    },
  },
});
```

### `src/app/_layout.tsx` (Rutas protegidas con `expo-router`)

```tsx
import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '../lib/auth/AuthContext';
import { queryClient } from '../lib/query/queryClient';
import { initTelemetry } from '../lib/telemetry/logger';
import { OfflineBanner } from '../components/OfflineBanner';
import '../lib/i18n';

initTelemetry();

function AuthGuard({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (status === 'loading') return;

    const rootSegment = segments[0];
    const inPublic = rootSegment === '(public)';
    const inGates = rootSegment === '(gates)';

    if (status === 'banned') {
      if (!inGates) router.replace('/(gates)/banned');
      return;
    }

    if (status === 'unauthenticated') {
      if (!inPublic) router.replace('/(public)/login');
      return;
    }

    // Autenticado: exigir verificación de correo antes de entrar a tabs de tienda
    if (user && !user.emailVerified) {
      if (!inGates) router.replace('/(gates)/verify-email');
      return;
    }

    // Enrutado por rol (ejemplo: despachador)
    if (user?.role === 'DISPATCHER' && rootSegment === '(tabs)') {
      router.replace('/dispatcher');
      return;
    }

    if (inPublic || inGates) {
      router.replace(user?.role === 'DISPATCHER' ? '/dispatcher' : '/(tabs)');
    }
  }, [status, user, segments, router]);

  return (
    <>
      <OfflineBanner />
      {children}
    </>
  );
}

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <AuthGuard>
          <Stack screenOptions={{ headerShown: false }} />
        </AuthGuard>
      </AuthProvider>
    </QueryClientProvider>
  );
}
```

### `src/lib/i18n/index.ts` y `src/lib/telemetry/logger.ts`

```ts
// src/lib/i18n/index.ts
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import * as Localization from 'expo-localization';

const resources = {
  es: {
    translation: {
      login_title: 'Iniciar sesión en KM CERO',
      captcha_label: 'Código de seguridad',
      captcha_wrong: 'El código no coincide. Genera uno nuevo e inténtalo.',
      email_verify_title: 'Verifica tu correo electrónico',
      out_of_stock: 'Agotado',
      available: 'Disponible',
      low_stock: 'Últimas unidades',
      pay_transfermovil: 'Pagar con Transfermóvil',
    },
  },
  en: {
    translation: {
      login_title: 'Sign in to KM CERO',
      captcha_label: 'Security code',
      captcha_wrong: 'Code mismatch. Please try the new code.',
      email_verify_title: 'Verify your email address',
      out_of_stock: 'Out of stock',
      available: 'Available',
      low_stock: 'Low stock',
      pay_transfermovil: 'Pay with Transfermóvil',
    },
  },
};

const deviceLang = Localization.getLocales()[0]?.languageCode === 'en' ? 'en' : 'es';

void i18n.use(initReactI18next).init({
  resources,
  lng: deviceLang,
  fallbackLng: 'es',
  interpolation: { escapeValue: false },
});

export default i18n;
```

```ts
// src/lib/telemetry/logger.ts
import * as Sentry from '@sentry/react-native';
import { APP_ENV } from '../config/env';
import { buildBaseBrowserHeaders } from '../api/headers';

export function initTelemetry() {
  if (!APP_ENV.sentryDsn) return;
  Sentry.init({
    dsn: APP_ENV.sentryDsn,
    environment: APP_ENV.env,
    tracesSampleRate: APP_ENV.env === 'production' ? 0.15 : 1.0,
    beforeSend(event) {
      // Nunca enviar tokens JWT, x-cs, x-dp, carnets ni teléfonos en headers/breadcrumbs
      if (event.request?.headers) {
        delete event.request.headers.Authorization;
        delete event.request.headers['x-cs'];
        delete event.request.headers['x-dp'];
        delete event.request.headers['x-dp-proof'];
      }
      return event;
    },
  });
}

export async function logErrorToBackend(error: unknown, context: string) {
  const rawMessage = error instanceof Error ? error.message : String(error);
  const safeMsg = `[mobile:${APP_ENV.versionName}:${context}] ${rawMessage}`.slice(0, 300);
  if (APP_ENV.sentryDsn) Sentry.captureException(error);

  await fetch(`${APP_ENV.apiBaseUrl}/api/log-client-error`, {
    method: 'POST',
    headers: {
      ...buildBaseBrowserHeaders(),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: safeMsg }),
  }).catch(() => {});
}
```
