# 5. Implementación en Expo + React Native (Parte B: Pantallas, Media, SSE y Módulo Nativo)

---

## 5.8 Pantalla de Login con Captcha SVG (`src/app/(public)/login.tsx`)

El servidor devuelve el captcha como XML `<svg ...>` desde `GET paths[po[6]]?purpose=login`. Con `react-native-svg` (`SvgXml`) se renderiza directamente sin WebView. Ante cualquier `CaptchaError` se recarga automáticamente un captcha nuevo (porque cada `captchaId` es de un solo uso).

```tsx
// src/components/SvgCaptchaBox.tsx
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

export function SvgCaptchaBox(props: {
  svg: string | null;
  loading: boolean;
  onRefresh: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.svgBox}>
        {props.loading ? (
          <ActivityIndicator />
        ) : props.svg ? (
          <SvgXml xml={props.svg} width={160} height={54} />
        ) : (
          <Text style={styles.placeholder}>Sin captcha</Text>
        )}
      </View>
      <Pressable onPress={props.onRefresh} style={styles.refreshBtn}>
        <Text style={styles.refreshText}>Otro código</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  svgBox: {
    width: 168,
    height: 58,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  placeholder: { color: '#64748B', fontSize: 12 },
  refreshBtn: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#E2E8F0',
  },
  refreshText: { fontWeight: '600', color: '#0F172A' },
});
```

```tsx
// src/app/(public)/login.tsx
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useAuth } from '../../lib/auth/AuthContext';
import { apiRequest } from '../../lib/api/httpClient';
import { BannedError, CaptchaError } from '../../lib/api/errors';
import { SvgCaptchaBox } from '../../components/SvgCaptchaBox';

export default function LoginScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [captchaId, setCaptchaId] = useState('');
  const [captchaSvg, setCaptchaSvg] = useState<string | null>(null);
  const [captchaAnswer, setCaptchaAnswer] = useState('');
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadCaptcha = useCallback(async () => {
    setLoadingCaptcha(true);
    try {
      const res = await apiRequest({
        method: 'GET',
        pathKind: 'captcha',
        query: { purpose: 'login' },
        withAuth: false,
        withDevicePass: true,
      });
      if (!res.ok) throw new Error(`captcha_http_${res.status}`);
      const json = (await res.json()) as { captchaId: string; svg: string };
      setCaptchaId(json.captchaId);
      setCaptchaSvg(json.svg);
      setCaptchaAnswer('');
    } catch (err) {
      Alert.alert(
        'Error',
        err instanceof Error ? err.message : 'No se pudo cargar el código de seguridad.',
      );
    } finally {
      setLoadingCaptcha(false);
    }
  }, []);

  useEffect(() => {
    void loadCaptcha();
  }, [loadCaptcha]);

  const onSubmit = async () => {
    if (!email.trim() || !password || !captchaId || !captchaAnswer.trim()) {
      Alert.alert('Campos requeridos', 'Completa tu correo, contraseña y código.');
      return;
    }
    setSubmitting(true);
    try {
      await login({
        email: email.trim(),
        password,
        svgCaptchaId: captchaId,
        svgCaptchaAnswer: captchaAnswer.trim(),
      });
    } catch (err) {
      if (err instanceof CaptchaError) {
        Alert.alert('Código incorrecto', err.message);
        await loadCaptcha(); // Obligatorio: el captcha anterior se consumió
      } else if (err instanceof BannedError) {
        Alert.alert('Cuenta suspendida', err.banReason ?? err.message);
      } else {
        Alert.alert('No se pudo iniciar sesión', err instanceof Error ? err.message : 'Error');
        await loadCaptcha();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>KM CERO</Text>
      <TextInput
        style={styles.input}
        placeholder="Correo electrónico"
        autoCapitalize="none"
        keyboardType="email-address"
        value={email}
        onChangeText={setEmail}
      />
      <TextInput
        style={styles.input}
        placeholder="Contraseña"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <SvgCaptchaBox svg={captchaSvg} loading={loadingCaptcha} onRefresh={loadCaptcha} />
      <TextInput
        style={styles.input}
        placeholder="Escribe los caracteres de la imagen"
        autoCapitalize="none"
        value={captchaAnswer}
        onChangeText={setCaptchaAnswer}
      />
      <Pressable
        style={[styles.btn, submitting && styles.btnDisabled]}
        disabled={submitting}
        onPress={onSubmit}
      >
        {submitting ? (
          <ActivityIndicator color="#FFFFFF" />
        ) : (
          <Text style={styles.btnText}>Entrar</Text>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center', padding: 20, gap: 12, backgroundColor: '#F8FAFC' },
  title: { fontSize: 28, fontWeight: '800', color: '#0F172A', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
  },
  btn: {
    backgroundColor: '#0284C7',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 16 },
});
```

---

## 5.9 Catálogo, Carrito (`pi` + `cx` + Cola) y Checkout Transfermóvil

```ts
// src/lib/api/shopService.ts
import { unwrapOpaqueW0, wrapOpaqueW0 } from '../crypto/opaqueCrypto';
import { solveSyncChallengeToCx } from '../crypto/altchaSolver';
import { secureStorage } from '../storage/secureStorage';
import { OutOfSyncError } from './errors';
import { graphqlRequest, opaqueMutation } from './graphqlClient';
import { apiRequest } from './httpClient';

export type CatalogProduct = {
  id: string;
  code: string;
  title: string;
  price: number;
  images: string[];
  stockAvailabilityTier: 'AVAILABLE' | 'LOW' | 'OUT' | null;
  isInStock: boolean;
  highDemandReservationQueue: boolean;
  dailyMinQuantityPerUser: number | null;
  dailyMaxQuantityPerUser: number | null;
  deliveryOptions: Array<'PICKUP' | 'DELIVERY'>;
};

const PRODUCTS_QUERY = `
  query ShopProducts($limit: Int, $offset: Int, $search: String, $category: String) {
    products(limit: $limit, offset: $offset, search: $search, category: $category) {
      products {
        id code title price images
        stockAvailabilityTier isInStock
        highDemandReservationQueue
        dailyMinQuantityPerUser dailyMaxQuantityPerUser
        deliveryOptions
      }
      total hasNextPage
    }
  }
`;

export async function fetchProducts(vars: {
  limit?: number;
  offset?: number;
  search?: string;
  category?: string;
}) {
  const data = await graphqlRequest<{
    products: { products: CatalogProduct[]; total: number; hasNextPage: boolean };
  }>({
    query: PRODUCTS_QUERY,
    variables: { limit: 24, offset: 0, ...vars },
  });
  return data.products;
}

async function fetchPurchaseIntent(
  productId: string,
  quantity: number,
  humanPass: string,
): Promise<string | undefined> {
  const body = JSON.stringify({
    p: wrapOpaqueW0(JSON.stringify({ productId, quantity }), humanPass),
  });
  const res = await apiRequest({
    method: 'POST',
    pathKind: 'purchaseIntent',
    bodyBytes: body,
    withAuth: true,
    withDevicePass: true,
    withHumanPass: true,
  });
  if (!res.ok) throw new OutOfSyncError('No se pudo emitir purchase-intent.');
  const json = (await res.json()) as { p?: string };
  if (!json.p) throw new OutOfSyncError('purchase-intent vacío.');
  const dec = JSON.parse(unwrapOpaqueW0(json.p, humanPass)) as {
    needed: boolean;
    pi: string | null;
  };
  return dec.needed ? (dec.pi ?? undefined) : undefined;
}

async function fetchAndSolveCx(humanPass: string): Promise<string> {
  const res = await apiRequest({
    method: 'GET',
    pathKind: 'sync',
    withAuth: true,
    withDevicePass: true,
    withHumanPass: true,
  });
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    throw new OutOfSyncError('Sesión de verificación expirada.');
  }
  if (!res.ok) throw new Error(`sync_http_${res.status}`);
  const json = (await res.json()) as { p?: string };
  if (!json.p) throw new Error('sync_empty');
  const challenge = JSON.parse(unwrapOpaqueW0(json.p, humanPass));
  return solveSyncChallengeToCx(challenge, humanPass);
}

/**
 * Flujo oficial completo para agregar al carrito:
 * 1. purchase-intent -> pi (cifrado con x-cs)
 * 2. sync -> resuelve ALTCHA PBKDF2 -> cx (cifrado con x-cs)
 * 3. mutación opaca ops[2] (x3c8d)
 * 4. Si responde job != null, hace polling a cartReservationJob(id)
 */
export async function addToCartOfficial(productId: string, quantity: number) {
  const humanPass = await secureStorage.getHumanPass();
  if (!humanPass) throw new OutOfSyncError('Falta credencial x-cs.');

  const [pi, cx] = await Promise.all([
    fetchPurchaseIntent(productId, quantity, humanPass),
    fetchAndSolveCx(humanPass),
  ]);

  const result = await opaqueMutation<
    { productId: string; quantity: number; cx: string; pi?: string },
    {
      cart: unknown;
      job: { id: string; status: string } | null;
      quantityCapped: boolean;
      stockAvailabilityTier: string;
    }
  >({
    kind: 'addToCart',
    payload: { productId, quantity, cx, ...(pi ? { pi } : {}) },
  });

  if (result.job?.id) {
    return await waitCartReservationJob(result.job.id);
  }
  return result;
}

async function waitCartReservationJob(jobId: string) {
  const JOB_QUERY = `
    query CartJob($id: ID!) {
      cartReservationJob(id: $id) { id status position errorMessage }
    }
  `;
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const res = await graphqlRequest<{
      cartReservationJob: { id: string; status: string; errorMessage?: string };
    }>({ query: JOB_QUERY, variables: { id: jobId } });
    const st = res.cartReservationJob.status;
    if (st === 'COMPLETED') return res.cartReservationJob;
    if (st === 'FAILED' || st === 'CANCELLED') {
      throw new Error(res.cartReservationJob.errorMessage || 'Reserva fallida.');
    }
  }
  throw new Error('Tiempo de espera agotado en cola de reserva.');
}

/**
 * Inicia o reanuda pago Transfermóvil mediante POST /api/client/{pay}.
 * Envía un cx NUEVO distinto al usado en addToCart.
 */
export async function payWithTransfermovil(params: {
  phone: string;
  shippingAddressId: string;
  itemDeliveryMethods: Array<{
    productId: string;
    deliveryMethod: 'PICKUP' | 'DELIVERY';
    branchId?: string;
  }>;
  resumeOrderNumber?: string | null;
}) {
  const humanPass = await secureStorage.getHumanPass();
  if (!humanPass) throw new OutOfSyncError('Falta credencial x-cs.');

  const cx = await fetchAndSolveCx(humanPass);
  const payload = {
    phone: params.phone,
    cx,
    metadata: {
      shippingAddressId: params.shippingAddressId,
      itemDeliveryMethods: JSON.stringify(params.itemDeliveryMethods),
    },
    ...(params.resumeOrderNumber ? { resumeOrderNumber: params.resumeOrderNumber } : {}),
  };

  const res = await apiRequest({
    method: 'POST',
    pathKind: 'pay',
    bodyBytes: JSON.stringify({ p: wrapOpaqueW0(JSON.stringify(payload), humanPass) }),
    withAuth: true,
    withDevicePass: true,
    withHumanPass: true,
    timeoutMs: 25_000,
    maxRetries: 0, // Nunca reintentar POST de pago ciegamente para evitar doble cobro
  });

  const body = (await res.json().catch(() => ({}))) as {
    p?: string;
    error?: string;
    code?: string;
  };
  if (body.p) {
    const dec = JSON.parse(unwrapOpaqueW0(body.p, humanPass)) as {
      success?: boolean;
      orderNumber?: string;
      orderId?: string;
      amount?: number;
      qrCode?: string;
      needsTmRegister?: boolean;
      error?: string;
    };
    if (!res.ok) {
      if (dec.needsTmRegister && dec.orderNumber) {
        return { ...dec, needsTmRegister: true };
      }
      throw new Error(dec.error || `pay_http_${res.status}`);
    }
    return dec;
  }

  if (body.code === 'CLIENT_OUT_OF_SYNC') {
    throw new OutOfSyncError(body.error);
  }
  throw new Error(body.error || `pay_http_${res.status}`);
}
```

### Ejemplo UI: Pantalla de Pago Transfermóvil (QR + Abrir App + Polling)

```tsx
// src/app/(tabs)/orders.tsx (fragmento de acción de pago TM)
import React, { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { apiRequest } from '../../lib/api/httpClient';

export function TransfermovilPayBox(props: {
  orderNumber: string;
  qrCode: string;
  onPaid: () => void;
}) {
  const [paid, setPaid] = useState(false);

  // Polling ligero contra GET /api/transfermovil/status (solo lectura BD, cada 4 s)
  useEffect(() => {
    if (paid) return;
    const id = setInterval(async () => {
      try {
        const res = await apiRequest({
          method: 'GET',
          path: '/api/transfermovil/status',
          query: { externalId: props.orderNumber },
          withAuth: true,
          withDevicePass: false,
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          local?: { paymentStatus?: string };
        };
        if (json.local?.paymentStatus === 'PAID') {
          setPaid(true);
          props.onPaid();
        }
      } catch {
        // Ignorar fallo transitorio de red en polling
      }
    }, 4000);
    return () => clearInterval(id);
  }, [props.orderNumber, paid, props]);

  const openTransfermovilAndroid = async () => {
    if (Platform.OS !== 'android') return;
    // Intent documentado en app/api/transfermovil/open-app/route.ts
    const intentUrl =
      `intent://send/#Intent;action=android.intent.action.SEND;` +
      `type=text/plain;package=cu.etecsa.cubacel.tr.tm;` +
      `S.android.intent.extra.TEXT=${encodeURIComponent(props.qrCode)};end`;
    await Linking.openURL(intentUrl).catch(() => {});
  };

  return (
    <View style={{ alignItems: 'center', gap: 16, padding: 20 }}>
      <QRCode value={props.qrCode} size={220} />
      <Text>Pedido: {props.orderNumber}</Text>
      {Platform.OS === 'android' && (
        <Pressable
          onPress={openTransfermovilAndroid}
          style={{ backgroundColor: '#0284C7', padding: 14, borderRadius: 10 }}
        >
          <Text style={{ color: '#FFF', fontWeight: '700' }}>Abrir Transfermóvil</Text>
        </Pressable>
      )}
    </View>
  );
}
```

---

## 5.10 Subida de imágenes (`POST /api/upload-image`)

```ts
// src/lib/api/uploadService.ts
import * as ImagePicker from 'expo-image-picker';
import { apiRequest } from './httpClient';

export async function pickAndUploadImage(context: 'avatar' | 'product'): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw new Error('Permiso de galería denegado.');
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 0.85,
  });
  if (picked.canceled || !picked.assets[0]) return null;

  const asset = picked.assets[0];
  const form = new FormData();
  form.append('context', context);
  form.append('file', {
    uri: asset.uri,
    name: asset.fileName ?? `upload_${Date.now()}.jpg`,
    type: asset.mimeType ?? 'image/jpeg',
  } as unknown as Blob);

  const res = await apiRequest({
    method: 'POST',
    path: '/api/upload-image',
    bodyBytes: form,
    withAuth: true,
    withDevicePass: false,
    timeoutMs: 30_000,
    maxRetries: 1,
  });

  const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !json.url) {
    throw new Error(json.error || `Error subiendo imagen (${res.status})`);
  }
  return json.url;
}
```

> **Nota para imágenes mostradas en catálogo:** El endpoint `/api/media/[...path]` sirve originales y miniaturas. Para ahorrar datos móviles en Cuba, al renderizar listados usa `expo-image` solicitando la variante `.thumb.webp` cuando la URL pertenezca a `/api/media/` (ver `docs/apk-shop-catalogo-y-seguridad.md`).

---

## 5.11 Notificaciones en vivo: SSE actual (`cupet-push-gateway`) + `expo-notifications`

El backend actual (`services/push-gateway/server.mjs`) **no envía FCM ni Expo Push API**; entrega alertas mediante **SSE (`GET /api/notifications/stream`)** con reconexión por `?since=` y confirmación por `POST /api/notifications/ack`.

### Cómo conectarse en React Native sin `EventSource` nativo

React Native no incluye `EventSource` en Hermes por defecto, pero el streaming incremental se puede implementar leyendo `xhr.responseText` o `react-native-sse` + disparando notificaciones locales con `expo-notifications`.

```ts
// src/lib/notifications/sseClient.ts
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { APP_ENV } from '../config/env';
import { buildBaseBrowserHeaders } from '../api/headers';
import { secureStorage } from '../storage/secureStorage';

const LAST_SINCE_KEY = 'kmcero.notif.last_since';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export class PushSseClient {
  private xhr: XMLHttpRequest | null = null;
  private stopped = false;
  private backoffMs = 2000;
  private cursor = 0;

  async start() {
    this.stopped = false;
    await Notifications.requestPermissionsAsync();
    await this.connect();
  }

  stop() {
    this.stopped = true;
    this.xhr?.abort();
    this.xhr = null;
  }

  private async connect() {
    if (this.stopped) return;
    const jwt = await secureStorage.getJwt();
    if (!jwt) return;

    const savedSince = await SecureStore.getItemAsync(LAST_SINCE_KEY);
    const sinceParam = savedSince ? `?since=${encodeURIComponent(savedSince)}` : '';

    const xhr = new XMLHttpRequest();
    this.xhr = xhr;
    xhr.open('GET', `${APP_ENV.apiBaseUrl}/api/notifications/stream${sinceParam}`, true);
    const baseHeaders = buildBaseBrowserHeaders();
    Object.entries(baseHeaders).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.setRequestHeader('Authorization', `Bearer ${jwt}`);
    xhr.setRequestHeader('Accept', 'text/event-stream');

    xhr.onprogress = () => {
      const chunk = xhr.responseText.slice(this.cursor);
      this.cursor = xhr.responseText.length;
      this.parseSseBuffer(chunk);
    };

    xhr.onload = () => this.scheduleReconnect();
    xhr.onerror = () => this.scheduleReconnect();
    xhr.ontimeout = () => this.scheduleReconnect();
    this.cursor = 0;
    this.backoffMs = 2000;
    xhr.send();
  }

  private scheduleReconnect() {
    if (this.stopped) return;
    const delay = this.backoffMs;
    this.backoffMs = Math.min(30_000, this.backoffMs * 2);
    setTimeout(() => void this.connect(), delay);
  }

  private parseSseBuffer(text: string) {
    const events = text.split('\n\n');
    for (const block of events) {
      if (!block.trim() || block.startsWith(':')) continue; // ignora `: ping` cada 30s
      let id = '';
      let data = '';
      for (const line of block.split('\n')) {
        if (line.startsWith('id:')) id = line.slice(3).trim();
        if (line.startsWith('data:')) data += line.slice(5).trim();
      }
      if (!data) continue;
      void this.handleEvent(id, data);
    }
  }

  private async handleEvent(id: string, rawData: string) {
    try {
      const evt = JSON.parse(rawData) as {
        id?: string;
        type?: string;
        title?: string;
        message?: string;
        topic?: string;
        createdAt?: string | number;
      };
      const eventId = id || evt.id;

      await Notifications.scheduleNotificationAsync({
        content: {
          title: evt.title ?? 'KM CERO',
          body: evt.message ?? 'Tienes una nueva actualización.',
          data: evt,
        },
        trigger: null,
      });

      const ts = Date.now();
      await SecureStore.setItemAsync(LAST_SINCE_KEY, String(ts));

      // Confirmar eventos personales (no broadcasts de stock)
      if (eventId && evt.topic !== 'stock') {
        const jwt = await secureStorage.getJwt();
        if (jwt) {
          await fetch(`${APP_ENV.apiBaseUrl}/api/notifications/ack`, {
            method: 'POST',
            headers: {
              ...buildBaseBrowserHeaders(),
              'Content-Type': 'application/json',
              Authorization: `Bearer ${jwt}`,
            },
            body: JSON.stringify({ id: eventId }),
          }).catch(() => {});
        }
      }
    } catch {
      // payload no JSON o parcial
    }
  }
}
```

> **Realidad en segundo plano (Android / iOS):**  
> - Mientras el usuario mantiene la app abierta o en memoria reciente, el SSE funciona bien.  
> - Si el SO mata el proceso en segundo plano, Android requiere un **Foreground Service** persistente (ej. vía `@notifee/react-native` o servicio Kotlin en `modules/`) y en **iOS no se permiten conexiones SSE infinitas en segundo plano**; para despertar la app cerrada en iOS y Android sin batería extra se requiere implementar la propuesta de **Expo Push / FCM / APNs** del capítulo siguiente.

---

## 5.12 Deep Links, Universal Links y Force Update

### Deep Links (`src/app/+native-intent.tsx` o listener en `_layout.tsx`)

```ts
// src/lib/linking/deepLinks.ts
import * as Linking from 'expo-linking';
import type { Router } from 'expo-router';
import { graphqlRequest } from '../api/graphqlClient';

export async function handleIncomingUrl(url: string, router: Router) {
  const parsed = Linking.parse(url);
  // Ej: https://www.kmcero.cu/verificar-email?token=abc o kmcero://verificar-email?token=abc
  if (parsed.path?.includes('verificar-email') && typeof parsed.queryParams?.token === 'string') {
    await graphqlRequest({
      query: `mutation Verify($t: String!) { verifyEmail(token: $t) { id emailVerified } }`,
      variables: { t: parsed.queryParams.token },
      withAuth: false,
    }).catch(() => {});
    router.replace('/(tabs)');
    return;
  }

  if (parsed.path?.startsWith('product/')) {
    const id = parsed.path.replace('product/', '');
    router.push(`/product/${id}`);
  }
}
```

### Force Update Check (**[PROPUESTA]** para el endpoint `GET /api/app/version`)

```ts
// src/lib/api/versionGuard.ts
import { Platform } from 'react-native';
import { APP_ENV } from '../config/env';
import { ForceUpdateRequiredError } from './errors';
import { buildBaseBrowserHeaders } from './headers';

export type AppVersionPolicy = {
  minVersionCode: number;
  latestVersionCode: number;
  forceUpdate: boolean;
  updateUrl: string;
  message?: string;
};

export async function checkAppVersionPolicy(): Promise<AppVersionPolicy | null> {
  try {
    const res = await fetch(
      `${APP_ENV.apiBaseUrl}/api/app/version?platform=${Platform.OS}&packageId=${encodeURIComponent(APP_ENV.packageId)}&versionCode=${APP_ENV.versionCode}`,
      { headers: buildBaseBrowserHeaders() },
    );
    if (res.status === 404) return null; // Endpoint aún no desplegado en backend
    if (!res.ok) return null;
    const policy = (await res.json()) as AppVersionPolicy;
    if (policy.forceUpdate && APP_ENV.versionCode < policy.minVersionCode) {
      throw new ForceUpdateRequiredError(
        policy.minVersionCode,
        policy.updateUrl,
        policy.message,
      );
    }
    return policy;
  } catch (err) {
    if (err instanceof ForceUpdateRequiredError) throw err;
    return null; // Fail-open ante corte temporal de red
  }
}
```

---

## 5.13 Módulo Nativo Expo (`expo-modules-api`) para Keystore EC P-256 + PoP + TLS Pinning

Para cumplir `APP_INSTALLATION_MODE=enforce` (`t=4` PoP) y obtener la firma SHA-256 real del APK sin hardcodearla en JS, creamos el módulo local `modules/kmcero-keystore/`.

### `modules/kmcero-keystore/expo-module.config.json` & `index.ts`

```json
{
  "platforms": ["apple", "android"],
  "apple": { "modules": ["KmceroKeystoreModule"] },
  "android": { "modules": ["cu.cupet.isp.keystore.KmceroKeystoreModule"] }
}
```

```ts
// modules/kmcero-keystore/index.ts
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

type NativeKeystoreModule = {
  ensureSigningKey(): Promise<{ publicKeySpkiB64Url: string; jkt: string }>;
  signBase64Url(payloadBytes: Uint8Array): Promise<string>;
  getSigningCertSha256Hex(): Promise<string>;
  requestPlayIntegrityToken?(nonce: string): Promise<string>;
};

const Native = requireOptionalNativeModule<NativeKeystoreModule>('KmceroKeystore');

export const KmceroKeystore = {
  isNativeAvailable(): boolean {
    return Boolean(Native);
  },

  async ensureSigningKey() {
    if (!Native) throw new Error('KmceroKeystore requiere Development Build (no Expo Go).');
    return Native.ensureSigningKey();
  },

  async signBase64Url(bytes: Uint8Array): Promise<string> {
    if (!Native) throw new Error('KmceroKeystore requiere Development Build.');
    return Native.signBase64Url(bytes);
  },

  async getSigningCertSha256Hex(): Promise<string> {
    if (Native) return Native.getSigningCertSha256Hex();
    // Solo fallback dev para Expo Go con APP_INSTALLATION_MODE=off
    return process.env.EXPO_PUBLIC_DEV_CERT_SHA256 ?? '';
  },

  /**
   * Credenciales de bootstrap (kid/secret) inyectadas en tiempo de compilación nativa
   * vía gradle.properties / BuildConfig (nunca en EXPO_PUBLIC_* si buscas mayor fricción).
   */
  pickBootstrapCredential(serverKids: string[]): { kid: string; secret: string } {
    const kid = serverKids[0] ?? 'legacy';
    return {
      kid,
      secret: process.env.EXPO_PUBLIC_DEV_APP_HMAC ?? '',
    };
  },

  getLegacyHmacSecret(): string {
    return process.env.EXPO_PUBLIC_DEV_APP_HMAC ?? '';
  },

  async getPlatformAttestationToken(nonce: string): Promise<string | null> {
    if (Platform.OS === 'android' && Native?.requestPlayIntegrityToken) {
      return Native.requestPlayIntegrityToken(nonce).catch(() => null);
    }
    return null;
  },
};
```

### Implementación Kotlin (`modules/kmcero-keystore/android/src/main/java/cu/cupet/isp/keystore/KmceroKeystoreModule.kt`)

```kotlin
package cu.cupet.isp.keystore

import android.content.pm.PackageManager
import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.ECGenParameterSpec

class KmceroKeystoreModule : Module() {
  private val alias = "kmcero_pop_ec_p256_v1"

  override fun definition() = ModuleDefinition {
    Name("KmceroKeystore")

    AsyncFunction("ensureSigningKey") {
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      if (!ks.containsAlias(alias)) {
        val kpg = KeyPairGenerator.getInstance(
          KeyProperties.KEY_ALGORITHM_EC,
          "AndroidKeyStore"
        )
        val spec = KeyGenParameterSpec.Builder(
          alias,
          KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY
        )
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)
          .build()
        kpg.initialize(spec)
        kpg.generateKeyPair()
      }

      val spkiBytes = ks.getCertificate(alias).publicKey.encoded
      val spkiB64Url = Base64.encodeToString(
        spkiBytes,
        Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
      )
      val digest = MessageDigest.getInstance("SHA-256").digest(spkiBytes)
      val jkt = Base64.encodeToString(
        digest,
        Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
      )

      mapOf("publicKeySpkiB64Url" to spkiB64Url, "jkt" to jkt)
    }

    AsyncFunction("signBase64Url") { payload: ByteArray ->
      val ks = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
      val privateKey = ks.getKey(alias, null) as java.security.PrivateKey
      val sig = Signature.getInstance("SHA256withECDSA").apply {
        initSign(privateKey)
        update(payload)
      }.sign() // Java retorna ASN.1 DER, compatible directo con verifyRequestPop del servidor
      Base64.encodeToString(sig, Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
    }

    AsyncFunction("getSigningCertSha256Hex") {
      val ctx = appContext.reactContext ?: throw IllegalStateException("Sin contexto")
      val pm = ctx.packageManager
      val pkg = ctx.packageName
      val sigBytes = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES)
        info.signingInfo?.apkContentsSigners?.firstOrNull()?.toByteArray()
      } else {
        @Suppress("DEPRECATION")
        pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES).signatures?.firstOrNull()?.toByteArray()
      } ?: throw IllegalStateException("No se encontró firma del APK")

      val sha = MessageDigest.getInstance("SHA-256").digest(sigBytes)
      sha.joinToString("") { "%02x".format(it) }
    }
  }
}
```

### Implementación Swift (`modules/kmcero-keystore/ios/KmceroKeystoreModule.swift`)

*(Recordar que iOS `SecKeyCreateSignature(.ecdsaSignatureMessageX962SHA256)` ya produce formato ASN.1 DER y `SecKeyCopyExternalRepresentation` devuelve punto `0x04||X||Y` al que debe anteponerse la cabecera SPKI P-256 de 26 bytes para coincidir con `createPublicKey({ format: 'der', type: 'spki' })` de Node.js).*

```swift
import ExpoModulesCore
import Security
import CryptoKit

public class KmceroKeystoreModule: Module {
  private let tag = "cu.cupet.isp.kmcero.pop.v1".data(using: .utf8)!
  // Cabecera ASN.1 SPKI estándar para EC P-256 (prime256v1)
  private let p256SpkiHeader = Data([
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00
  ])

  public func definition() -> ModuleDefinition {
    Name("KmceroKeystore")

    AsyncFunction("ensureSigningKey") { () -> [String: String] in
      let privKey = try self.loadOrCreateKey()
      guard let pubKey = SecKeyCopyPublicKey(privKey),
            let rawPub = SecKeyCopyExternalRepresentation(pubKey, nil) as Data? else {
        throw NSError(domain: "KmceroKeystore", code: 1)
      }
      var spki = self.p256SpkiHeader
      spki.append(rawPub)
      let digest = Data(SHA256.hash(data: spki))
      return [
        "publicKeySpkiB64Url": self.b64Url(spki),
        "jkt": self.b64Url(digest)
      ]
    }

    AsyncFunction("signBase64Url") { (payload: Data) -> String in
      let privKey = try self.loadOrCreateKey()
      var error: Unmanaged<CFError>?
      guard let sig = SecKeyCreateSignature(
        privKey,
        .ecdsaSignatureMessageX962SHA256,
        payload as CFData,
        &error
      ) as Data? else {
        throw error!.takeRetainedValue() as Error
      }
      return self.b64Url(sig)
    }

    AsyncFunction("getSigningCertSha256Hex") { () -> String in
      return Bundle.main.bundleIdentifier ?? "cu.cupet.isp.kmcerocliente"
    }
  }

  private func loadOrCreateKey() throws -> SecKey {
    let query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: tag,
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecReturnRef as String: true
    ]
    var item: CFTypeRef?
    if SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess, let key = item {
      return (key as! SecKey)
    }
    let attrs: [String: Any] = [
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrKeySizeInBits as String: 256,
      kSecPrivateKeyAttrs as String: [
        kSecAttrIsPermanent as String: true,
        kSecAttrApplicationTag as String: tag,
        kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
      ]
    ]
    var err: Unmanaged<CFError>?
    guard let key = SecKeyCreateRandomKey(attrs as CFDictionary, &err) else {
      throw err!.takeRetainedValue() as Error
    }
    return key
  }

  private func b64Url(_ data: Data) -> String {
    return data.base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }
}
```

### Config Plugin para TLS Pinning y Cleartext (`plugins/withSecurityNetworkConfig.js`)

```js
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

module.exports = function withSecurityNetworkConfig(config, props = {}) {
  const isProd = props.isProd ?? true;

  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.$['android:networkSecurityConfig'] = '@xml/network_security_config';
    app.$['android:usesCleartextTraffic'] = isProd ? 'false' : 'true';
    return cfg;
  });

  config = withDangerousMod(config, [
    'android',
    (cfg) => {
      const xmlDir = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res/xml');
      fs.mkdirSync(xmlDir, { recursive: true });
      const xml = isProd
        ? `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <domain-config cleartextTrafficPermitted="false">
    <domain includeSubdomains="true">kmcero.cu</domain>
    <pin-set expiration="2027-12-31">
      <pin digest="SHA-256"><HASH_SPKI_CERTIFICADO_PRINCIPAL_BASE64></pin>
      <pin digest="SHA-256"><HASH_SPKI_CERTIFICADO_RESPALDO_BASE64></pin>
    </pin-set>
  </domain-config>
</network-security-config>`
        : `<?xml version="1.0" encoding="utf-8"?>
<network-security-config>
  <base-config cleartextTrafficPermitted="true" />
</network-security-config>`;
      fs.writeFileSync(path.join(xmlDir, 'network_security_config.xml'), xml, 'utf8');
      return cfg;
    },
  ]);

  return config;
};
```
