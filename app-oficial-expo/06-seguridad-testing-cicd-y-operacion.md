# 8. Seguridad, 9. Testing/CI-CD y 10. Troubleshooting, FAQ y Referencias

---

## 8. Seguridad: checklist, modelo de amenazas y respuesta ante incidentes

### 8.1 Checklist técnico de seguridad

- [ ] **Almacenamiento seguro:** `token` (JWT), `humanPass` (`x-cs`), `devicePass` (`x-dp`) y futuro `refreshToken` guardados exclusivamente en `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`), jamás en `AsyncStorage` ni `MMKV` sin cifrar.
- [ ] **Llave privada no exportable (`app-key` `t=4`):** Generada en `AndroidKeyStore` (Android) o `Secure Enclave` / Keychain (iOS) vía módulo nativo `KmceroKeystore`, nunca exportada ni persistida en JS.
- [ ] **TLS Certificate Pinning:** Configurado en `network_security_config.xml` (Android) / `TrustKit` o `NSPinnedDomains` (iOS) con el SHA-256 SPKI de producción **y al menos 1 pin de respaldo (CA intermedia o certificado futuro)** para evitar dejar inservible la app al renovar TLS.
- [ ] **Cómo obtener el pin SPKI de `www.kmcero.cu`:**
  ```bash
  openssl s_client -servername www.kmcero.cu -connect www.kmcero.cu:443 </dev/null 2>/dev/null \
    | openssl x509 -pubkey -noout \
    | openssl pkey -pubin -outform der \
    | openssl dgst -sha256 -binary \
    | openssl enc -base64
  ```
- [ ] **Ofuscación y endurecimiento de binario:**
  - Hermes activado (`"jsEngine": "hermes"`).
  - En `android/gradle.properties` (vía config plugin o `expo-build-properties`): `android.enableProguardInReleaseBuilds=true` y `android.enableShrinkResourcesInReleaseBuilds=true`.
  - Mantener reglas ProGuard para `expo.modules.**` y `cu.cupet.isp.keystore.**` sin exponer nombres internos innecesarios.
- [ ] **Secretos prohibidos en el bundle Expo (`EXPO_PUBLIC_*`):**
  - Nunca incluir: `JWT_SECRET`, `DEVICE_PASS_SECRET`, `HUMAN_PASS_SECRET`, `PURCHASE_INTENT_SECRET`, `ALTCHA_HMAC_SECRET`, `TRANSFERMOVIL_WEBHOOK_SECRET`, credenciales PostgreSQL/Redis/MinIO/SMTP/Gemini/Stripe, ni `APP_ATTEST_DEV_BYPASS_TOKEN`.
  - Incluso las claves `OFFICIAL_APP_HMAC_KEY` o bootstrap `kid` son recuperables por ingeniería inversa si el atacante descompila el APK: úsalas solo como barrera de inscripción junto con PoP `t=4` y rotación periódica por versión.
- [ ] **Rotación de claves:**
  - **Bootstrap HMAC en backend:** usa `OFFICIAL_APP_HMAC_CURRENT_KID` / `OFFICIAL_APP_HMAC_CURRENT_KEY` y `OFFICIAL_APP_HMAC_PREVIOUS_KID` / `OFFICIAL_APP_HMAC_PREVIOUS_KEY`. Al lanzar nueva versión de APK, gira el `kid` nuevo y tras vencer las versiones viejas retira el `PREVIOUS_KID`.
  - **Clave PoP del dispositivo:** la app puede rotar su par EC P-256 sin perder `installationId` llamando a `POST /api/client/installations/rotate`.
- [ ] **Revocación instantánea en backend:**
  - **Por compilación comprometida:** cambiar `AppBuild.status` a `REVOKED` en Prisma/Admin (corta de raíz nuevas inscripciones y peticiones `t=4` de ese `versionCode`/`certSha256`).
  - **Por dispositivo fraudulento:** revocar `AppInstallation` (`status: REVOKED`) y/o incrementar `revocationVersion` (`iv`).
  - **Por usuario:** incrementar `User.authVersion` o poner `isActive: false` + ban temporal/permanente.

---

### 8.2 Modelo de amenazas

| Amenaza | Cómo opera el atacante | Mitigación real en esta arquitectura |
| --- | --- | --- |
| **APK clonada / reempaquetada** (caso real `KmPlus` / `PetroShop`) | Descompila el APK oficial, altera el UI/código y lo firma con otro keystore para leer el backend. | El certificado de firma cambia (`certSha256` ≠ allowlist de `AppBuild`). Sin PoP válido y con UA/headers inconsistentes cae en `400/403` o en **poison operativo** (`OUT`, demoras de 3.5–12 s). |
| **MITM con proxy local** (Charles, mitmproxy, Burp) | Instala certificado CA de usuario para capturar `meta`, `x-dp`, `x-cs` y GraphQL. | **TLS Pinning SPKI** + `<trust-anchors>` sin certificados de usuario en release rechazan el proxy antes de enviar cabeceras. |
| **Ataque Replay** | Intercepta un `x-dp` o un payload `addToCart`/`pay` y lo reenvía desde un script Python/curl. | 1) En `t=4`, cada request exige `x-dp-nonce` único en Redis (`180 s`), `x-dp-ts` (±`90 s`) y firma ECDSA sobre método+ruta+cuerpo. 2) `cx` (ALTCHA) y `pi` (purchase-intent) son estrictamente **de un solo uso**. |
| **Bots / acaparadores de inventario** | Hilos paralelos consultando stock y llamando `addToCart` en milisegundos. | Rate limits por IP + `(userId, ip)`, cola `CartReservationJob`, presupuesto de `x-cs` (`HUMAN_PASS_BUDGET_MAX=20/h`), cupos diarios (`dailyMaxQuantityPerUser`), verificación de CI + FUC y límites por producto en detalle. |
| **Robo físico del teléfono** | Acceso a sesión abierta en el dispositivo. | Credenciales en `SecureStore` cifrado por hardware; cierre de sesión tras 24 h (JWT) o bloqueo por PIN/biometría local opcional en app. |

---

### 8.3 Respuesta ante incidentes

1. **Se filtró el secreto HMAC de bootstrap de una versión publicada:**
   - **Acción inmediata:** En backend, publicar nuevo `OFFICIAL_APP_HMAC_CURRENT_KID`/`KEY`, degradar el `AppBuild` afectado a `DRAINING` y activar el nuevo build `ACTIVE`; forzar actualización en usuarios (`ForceUpdateRequiredError` en `[PROPUESTA]`) y luego pasar el build viejo a `REVOKED`.
2. **Aparece una APK falsa en canales externos suplantando a KM CERO:**
   - Recoger su `packageId`, `certSha256` y `User-Agent` / patrón de headers.
   - Añadir su UA o patrón en Redis (`cupet:ua:blocked`) y/o habilitar `RISK_POLICY_MODE=ENFORCE` y `APP_INSTALLATION_MODE=enforce` para cortar clientes sin `AppBuild` legítimo.
3. **Abuso masivo desde cuentas válidas automatizadas (granjas):**
   - Activar `PURCHASE_INTENT_MODE=enforce`, ajustar `HUMAN_PASS_RELOGIN_DECAY`, verificar alertas de anomalía en panel `/dashboard/admin/security` y aplicar baneos con `BAN` por `userId` o IP.
4. **Fuga de `JWT_SECRET` o compromiso de backend:**
   - Rotar `JWT_SECRET`, `DEVICE_PASS_SECRET` y `HUMAN_PASS_SECRET` en servidor; reiniciar contenedores (`cupet-web`, `cupet-push-gateway`, `cupet-cron`). Todas las apps re-atestarán automáticamente en la siguiente petición y pedirán nuevo login.

---

## 9. Testing, CI/CD y publicación

### 9.1 Testing unitario y de integración (Jest + MSW)

Es fundamental validar que `wrapOpaqueW0` / `unwrapOpaqueW0`, `solveSyncChallengeToCx` y la cola anti-carrera de `httpClient.ts` coincidan exactamente con el servidor.

```ts
// __tests__/opaqueCrypto.test.ts
import {
  unwrapOpaqueW0,
  wrapOpaqueW0,
  sha256Bytes,
  toBase64Url,
  utf8ToBytes,
} from '../src/lib/crypto/opaqueCrypto';

describe('Compatibilidad criptográfica w0 con backend KM CERO', () => {
  it('cifra y descifra JSON preservando caracteres UTF-8', () => {
    const key = 'a7Kq2Z0pR9mT4wX1nJ6bV3sD';
    const payload = JSON.stringify({ ok: true, msg: 'Café y combustible' });
    const wrapped = wrapOpaqueW0(payload, key);

    expect(wrapped.startsWith('w0.')).toBe(true);
    expect(unwrapOpaqueW0(wrapped, key)).toBe(payload);
  });

  it('produce jkt base64url de 43 caracteres exactos desde SHA-256', () => {
    const jkt = toBase64Url(sha256Bytes(utf8ToBytes('spki-sample')));
    expect(jkt).toHaveLength(43);
    expect(jkt).not.toMatch(/[+/=]/);
  });
});
```

```ts
// __tests__/httpClient.test.ts (con MSW para simular 404 de rotación de slot y cola anti-carrera)
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { wrapOpaqueW0 } from '../src/lib/crypto/opaqueCrypto';
import { APP_ENV } from '../src/lib/config/env';

const server = setupServer(
  http.get(`${APP_ENV.apiBaseUrl}/api/client/meta`, () => {
    const plain = JSON.stringify({
      v: '1',
      exp: Date.now() + 60_000,
      ops: ['opL', 'opR', 'opC', 'opO'],
      paths: ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'],
      po: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      keys: ['s', 'a', 'w', 'nonce', 'dp', 'd', 'type', 'payload', 'mac', 'packageId', 'certSha256', 'b'],
      wk: '1',
      wv: '1',
    });
    return HttpResponse.json({ p: wrapOpaqueW0(plain, APP_ENV.opaqueAliasTransportKey) });
  }),
);

beforeAll(() => server.listen());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

test('resuelve paths permutados desde meta', async () => {
  const { metaStore } = await import('../src/lib/api/metaStore');
  metaStore.invalidate();
  const syncPath = await metaStore.getPath('sync');
  expect(syncPath).toBe('/api/client/s2');
});
```

### 9.2 Testing E2E con Maestro

**Maestro** funciona muy bien con Expo Development Builds sin requerir hooks complejos en Gradle/Xcode como Detox:

```yaml
# .maestro/login-and-shop.yaml
appId: cu.cupet.isp.kmcerocliente
---
- launchApp
- assertVisible: "KM CERO"
- tapOn: "Correo electrónico"
- inputText: "comprador.test@example.com"
- tapOn: "Contraseña"
- inputText: "ClaveSegura123"
# En entorno test (NODE_ENV!=production con CAPTCHA_DEV_EXPOSE_ANSWER=1)
- tapOn: "Entrar"
- assertVisible: "Disponible"
```

*(Nota: Si se utiliza Detox en lugar de Maestro, recordar añadir reglas de Keep para `androidx.test` y excluir TLS pinning en el buildType `debug`).*

---

### 9.3 CI/CD con EAS Build, EAS Submit y EAS Update (OTA)

Flujo recomendado en GitHub Actions / CI:
1. **PR / Push a `main`:** `npm run typecheck`, `npm test` (Jest + MSW), validación de `.env` sin secretos reales filtrados.
2. **Release Nativo (`eas build --platform android --profile production`):**
   - Descarga el certificado SHA-256 final con el que EAS firmó el `.aab` / `.apk` (`eas credentials`).
   - **Paso obligatorio ANTES de distribuir el binario:** Registrar el nuevo `(packageId, certSha256, versionCode, channel)` como **`AppBuild` = `ACTIVE`** en el panel de administración de KM CERO (`/dashboard/admin/security`) o mediante `POST /api/admin/security/app-builds`. Si olvidas este paso y `APP_INSTALLATION_MODE=enforce`, **ningún usuario de la nueva versión podrá atestar**.
3. **Publicación:**
   - **Google Play Store:** `eas submit --platform android --profile production` (subir `.aab`).
   - **Apple App Store:** `eas submit --platform ios --profile production`.
   - **Apklis / Descarga directa Cuba:** generar `.apk` (`"buildType": "apk"` en `eas.json`) y subir al portal Apklis y al CDN oficial de `kmcero.cu`.

#### Riesgos críticos de **EAS Update (OTA)** con este backend
1. **OTA NO actualiza código nativo:** Un `eas update` nunca modifica `network_security_config.xml` (TLS pins), `KmceroKeystoreModule.kt/.swift`, permisos del `AndroidManifest`, ni `versionCode` nativo.
2. **Desincronización de contrato PoP / Meta:** Si un OTA cambia la lógica de `httpClient.ts` o `attestClient.ts` y asume un módulo nativo nuevo que una versión vieja del binario no tiene, la app fallará en runtime (`NativeMethodNotFound`). Por eso `runtimeVersion: { policy: 'appVersion' }` es obligatorio: cada cambio nativo incrementa `version` para aislar canales OTA.
3. **No publiques secretos bootstrap vía OTA:** Enviar un nuevo HMAC secreto por EAS Update hace que cualquier usuario pueda extraer el bundle `.hbc` del caché OTA. Los secretos bootstrap deben viajar vinculados al binario nativo y rotarse junto con `AppBuild`.

---

## 10. Troubleshooting, FAQ, Checklist final y Referencias del repo

### 10.1 Tabla de Troubleshooting (`Síntoma → Causa → Solución`)

| Síntoma observado | Causa real en el backend | Solución |
| --- | --- | --- |
| **Todas las peticiones devuelven HTTP `403` con cuerpo vacío** | `User-Agent` contiene `okhttp` o `Dart` (`BLOCKED_USER_AGENTS`), o IP bloqueada por `IP Guard`, o firma PoP `t=4` inválida en modo `enforce`. | Verificar que `headers.ts` sobrescribe `User-Agent` con tokens Chrome + `OFFICIAL_APP_UA`. Si usas `t=4`, validar reloj del teléfono, `APP_POP_ORIGIN`, y que `bodySha256` coincida exactamente con los bytes enviados. |
| **El catálogo muestra `OUT` o tarda 4–12 segundos aunque hay inventario web** | Se activó **poison operativo** (`isOfficialAppTrustedRequest === false`). Ocurre si enviaste `OFFICIAL_APP_UA` **sin** tokens Chrome o sin `Sec-Fetch-Dest`/`Sec-Fetch-Mode`/`Sec-Fetch-Site`/`sec-ch-ua`. | Enviar **exactamente** todos los headers de `buildBaseBrowserHeaders()` junto con el UA híbrido Chrome + `OFFICIAL_APP_UA` y no consultar más de 20 veces seguidas el mismo detalle de SKU. |
| **HTTP `404` vacío en `captcha`, `sync`, `attest` o `pay`** | `OPAQUE_ALIAS_ROTATE=on` rechazó la ruta canónica o el slot en caché rotó y venció el período de gracia. | Usar siempre `metaStore.getPath(kind)` (con `paths[po[i]]`), invalidar `metaStore` al recibir `404` y reintentar 1 vez. |
| **`POST attest` (`app-key`) responde `400` vacío** | Claves JSON canónicas enviadas cuando `OPAQUE_ALIAS_ROTATE=on`, o `AppBuild` no existe / no está `ACTIVE` para `(packageId, certSha256, versionCode, channel)`, o `registrationSignature`/`bootstrap.mac` inválidos. | Mapear las claves de `attest` usando `meta.keys[]`, verificar el SHA-256 real de la APK registrada en `AppBuild` y revisar saltos de línea `\n` en `KM-CERO-ENROLL/1`. |
| **Error GraphQL `CLIENT_OUT_OF_SYNC` (ej. `ref: E_GATE_22`)** | `x-cs` vencido (>1 h), `cx` faltante/reusado/vencido, `pi` vencido (>180 s), o mutación llamada por nombre canónico (`x9f2a`/`x3c8d`) con rotación ON. | 1) Usar `meta.ops[]`. 2) Si `x-cs` expiró, pedir captcha SVG y llamar a `humanPassRenew`. 3) Generar nuevo `pi` y **nuevo** `cx` (nunca reusar `cx`). |
| **Error `BAD_USER_INPUT` al enviar captcha en login** | El `captchaId` se quema al primer intento (acierte o falle) o cambió el `User-Agent`/IP del request. | En cualquier error de login o captcha, llamar inmediatamente a `GET captcha?purpose=login` para obtener otro `captchaId`. |
| **HTTP `429` frecuente en `GET/POST /api/graphql` aunque el usuario está logueado** | `nginx/nginx.conf` (línea 288) solo asigna el tier `graphql_auth` (25 r/s) cuando detecta cookie `token`, dejando a `Authorization: Bearer` en el tier de 8 r/s. | Aplicar la corrección propuesta en Nginx (sección 7.4) para reconocer también `Authorization: Bearer` y agrupar queries en `shopPageBootstrap` / `myCartShop`. |
| **Error `403: Debes verificar tu correo electrónico antes de continuar`** | Cuenta nueva con `emailVerified: false` intentando abrir carrito, direcciones o pedidos. | Bloquear acceso a tabs de tienda en `AuthGuard` hasta que `user.emailVerified === true`, ofreciendo `resendVerificationEmail`. |
| **En LAN `http://192.168.x.x:3000`, `crypto.subtle` es `undefined`** | En entornos sin HTTPS, WebCrypto `SubtleCrypto` está deshabilitado por seguridad. | Utilizar exclusivamente nuestra implementación JS `wrapOpaqueW0` / `pbkdf2Sha256` (`opaqueCrypto.ts`), que no depende de `crypto.subtle`. |
| **Error al crear dirección con carnet cubano válido** | `FUC_ENABLED=true` en servidor y el nombre del destinatario no coincide con el ciudadano del directorio FUC (o tasa FUC superada). | Consultar primero `POST /api/fuc/lookup` para autocompletar el nombre oficial o validar el CI de 11 dígitos antes de enviar `createAddress`. |

---

### 10.2 Preguntas frecuentes (FAQ)

1. **¿Puedo desarrollar la app con Expo Go?**  
   Sí, **únicamente** en fases tempranas de UI si el servidor de desarrollo tiene `APP_INSTALLATION_MODE=off` y usas el fallback `app-hmac` o `APP_ATTEST_DEV_BYPASS=on`. Para **PoP (`t=4`) en Keystore, TLS Pinning y firma real del APK** es obligatorio usar **Expo Development Build (`expo-dev-client`)**.
2. **¿Por qué `products` siempre me devuelve `inventory: 0`?**  
   Por diseño de seguridad anti-scraping (`lib/graphql/schema/resolvers/product.ts`), el servidor oculta el inventario numérico exacto a cuentas `BUYER`. La app oficial debe guiarse por `stockAvailabilityTier` (`AVAILABLE` \| `LOW` \| `OUT`), `isInStock` y `userProductDailyUsage`.
3. **¿Tengo que usar Apollo Client en React Native o sirve `fetch` + TanStack Query?**  
   Cualquiera funciona porque el endpoint `/api/graphql` recibe `POST` JSON estándar (`{ query, variables }`). `fetch` + `@tanstack/react-query` suele integrarse mejor con el reintento de slots rotados `404` de `meta`, el cifrado `w0.` y las firmas PoP por petición que `ApolloClient` estándar.
4. **¿Cómo sabe el backend la versión de la app si `User-Agent` dice `Chrome/124`?**  
   A través de `versionCode` / `versionName` enviados en el enrollment `app-key` (vinculados al `buildId` del `x-dp` `t=4`), el sufijo `OFFICIAL_APP_UA_KMCERO/1.2.0` en `User-Agent` y, cuando implementes la propuesta 7.1, los parámetros de `GET /api/app/version`.

---

### 10.3 Checklist final de puesta en producción

**Backend (`tienda-virutal`):**
1. Configurar variables `.env` de producción: `OFFICIAL_APP_UA`, `OFFICIAL_APP_PACKAGE_ID`, `OFFICIAL_APP_CERT_SHA256`, `OFFICIAL_APP_HMAC_CURRENT_KID/KEY`, `OPAQUE_ALIAS_ROTATE=on`, `OPAQUE_PAYLOAD_ENCRYPTION=on`, `APP_POP_ORIGIN=https://www.kmcero.cu`, `APP_INSTALLATION_MODE=shadow` (subir a `enforce` tras validar telemetría de PoP).
2. Desactivar `APP_ATTEST_DEV_BYPASS` (debe estar en `off` en producción) y `CAPTCHA_DEV_EXPOSE_ANSWER`.
3. Registrar en base de datos (`AppBuild`) el `(packageId, certSha256, versionCode, channel)` exacto del APK/AAB firmado antes de publicar.
4. Aplicar ajuste en `nginx/nginx.conf` para tier `graphql_auth` con `Authorization: Bearer` (propuesta 7.4).
5. Desplegar propuestas priorizadas según roadmap: `/api/app/version` (force update), `/api/auth/refresh` (sesión >24 h), `assetlinks.json`/`apple-app-site-association` y Push Tokens (Expo Push/FCM).

**App Expo (`kmcero-mobile`):**
1. Verificar que `eas.json` (`production`) apunta a `https://www.kmcero.cu`, con `EXPO_PUBLIC_ENABLE_TLS_PINNING=true` y pins principal + respaldo actualizados.
2. Verificar con tráfico real (Proxy/Logs staging) que todas las peticiones incluyen el `User-Agent` híbrido inmutable + `Sec-Fetch-*` + `sec-ch-ua` + `x-dp` + `x-cs` (y `x-dp-proof` si `t=4`).
3. Confirmar en logs del panel `/dashboard/admin/security` que la app de pruebas aparece como **`app` confiable** (sin `header_mismatch`, sin `nonWebFlow`, sin poison operativo).
4. Probar flujo completo en dispositivo físico real en red cubana (datos móviles / Wi-Fi): registro → verificación email → catálogo → `addToCart` (con y sin cola `CartReservationJob`) → checkout Transfermóvil (abrir app `cu.etecsa.cubacel.tr.tm` + polling `PAID`) → SSE notificación en vivo → logout (`DELETE /api/auth/session`).

---

### 10.4 Referencias a archivos reales de este repositorio

- **Infraestructura y Proxy:** `next.config.mjs`, `nginx/nginx.conf`, `docker-compose.yml`, `.env.example`, `middleware.ts`.
- **Base de datos:** `prisma/schema.prisma` (`User`, `AppBuild`, `AppInstallation`, `AppInstallationKey`, `AppInstallationAccount`, `Product`, `Cart`, `CartReservationJob`, `Order`, `Notification`, `Announcement`).
- **Bootstrap, Aliases y Cifrado Opaco:**
  - `app/api/client/meta/route.ts`, `app/api/client/[slot]/route.ts`
  - `lib/graphql/opaque-alias-map.ts`, `lib/graphql/opaque-alias-rewrite.ts`, `lib/graphql/opaque-alias-transport.ts`, `lib/graphql/opaque-alias-client.ts`, `lib/graphql/opaque-mutation-ids.ts`
  - `lib/altcha/wrap.ts`, `lib/altcha/opaque-payload-encryption.ts`, `lib/altcha/server.ts`, `lib/altcha/client.ts`
- **Atestación, PoP y Anti-Abuso / Anti-Poison:**
  - `lib/fingerprint/attest-handlers.ts`, `lib/fingerprint/attest-alias-map.ts`, `lib/fingerprint/attest-alias-ids.ts`, `lib/fingerprint/device-pass.ts`, `lib/fingerprint/passive.ts`
  - `lib/attestation/app-hmac.ts`, `lib/attestation/hmac-keyring.ts`, `lib/attestation/enrollment.ts`, `lib/attestation/pop-canonical.ts`, `lib/attestation/request-pop.ts`, `lib/attestation/enforce-pop.ts`, `lib/attestation/play-integrity.ts`, `lib/attestation/dev-bypass.ts`
  - `app/api/client/attest/route.ts`, `app/api/client/installations/rotate/route.ts`
  - `lib/security/client-signal.ts`, `lib/security/blocked-user-agents.ts`, `lib/security/risk/pirate-signals.ts`, `lib/security/risk/buyer-degrade.ts`, `lib/security/risk/apk-operational-poison.ts`, `lib/security/purchase-intent.ts`
- **Auth, Captcha y Human-Pass:**
  - `lib/auth-jwt.ts`, `lib/auth/assert-email-verified.ts`, `lib/auth/require-admin-api.ts`, `lib/password-policy.ts`, `lib/identity-document.ts`
  - `lib/human-pass/server.ts`, `lib/captcha/server.ts`
  - `app/api/auth/session/route.ts`, `app/api/auth/google/route.ts`, `app/api/auth/forgot-password/route.ts`, `app/api/auth/reset-password/route.ts`, `app/api/auth/ban-status/route.ts`, `app/api/auth/registration-status/route.ts`, `app/api/human-pass/renew/route.ts`, `app/api/captcha/route.ts`
- **GraphQL y Endpoints de Negocio:**
  - `app/api/graphql/route.ts`, `lib/graphql/server.ts`, `lib/graphql/context.ts`, `lib/graphql/schema/typeDefs.ts`
  - `lib/graphql/schema/resolvers/auth.ts`, `product.ts`, `cart.ts`, `order.ts`, `address.ts`, `user.ts`, `notification.ts`
  - `app/api/client/sync/route.ts`, `app/api/client/purchase-intent/route.ts`, `app/api/client/pay/route.ts`
  - `app/api/transfermovil/status/route.ts`, `app/api/transfermovil/pay-session/route.ts`, `app/api/transfermovil/open-app/route.ts`
  - `app/api/checkout/laberinto/route.ts`, `app/api/checkout/route.ts`, `app/api/upload-image/route.ts`, `app/api/delete-image/route.ts`, `app/api/media/[...path]/route.ts`, `app/api/fuc/lookup/route.ts`, `app/api/dispatcher/offline-fulfill/route.ts`
- **Notificaciones en vivo (Push Gateway):**
  - `services/push-gateway/server.mjs`, `services/push-gateway/README.md`, `lib/notifications/push-events.ts`
- **Tests y Documentos previos relacionados:**
  - `scripts/official-app-add-to-cart.test.ts`
  - `docs/security/2026-11/10/mapa-choque-apks-abusivas-vs-tienda.md`
  - `docs/informes/2026-09/22/login-registro-app-oficial.md`
  - `docs/informes/2026-09/24/app-oficial-peticiones-anti-poison.md`
  - `docs/informes/2026-09/25/flujo-compra-completo-app.md`
  - `docs/informes/2026-10/06/notificaciones-app-oficial.md`
  - `docs/apk-shop-catalogo-y-seguridad.md`, `docs/apk-dispatcher-offline-fulfill.md`
