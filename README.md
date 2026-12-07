# KM CERO — App oficial (Expo SDK 58)

Cliente móvil TypeScript con autenticación real (captcha SVG, Google OAuth, PoP/keystore, SecureStore), TLS pinning opcional y UI de tienda.

**Camino principal = producción** (`APP_ENV=production`): attest **app-key (t=4) + PoP**, secreto bootstrap HMAC en el módulo nativo (no en el bundle JS).

## Arquitectura de navegación y núcleo (capítulo 03)

- **No usamos `expo-router`:** no aporta seguridad; la app ya navega con `App.tsx` + screens y un AuthContext es suficiente para guards de sesión.
- **Del 03 añadido aquí:** `AuthProvider` (hidratación SecureStore, wrappers login/logout/Google, 401→ban/clear), TanStack Query (`me` / `registrationStatus`), NetInfo + banner «Sin conexión», guards (`canAccessShop`, `resolveBootScreen`), stub force-update (`EXPO_PUBLIC_MIN_VERSION_CODE`). i18n/Sentry: hooks mínimos + TODO P2.
- **Shop P0 (capítulo 04):** catálogo real (`shopPageBootstrap` / `products`), carrito (`myCartShop` + `addToCart` con step-up `pi`/`cx` + cola `cartReservationJob`), checkout Transfermóvil (un POST `pay` + poll `GET /api/transfermovil/status`). Todo pasa por `httpClient`/`graphqlClient` (UA, Sec-Fetch, `x-dp`, `x-cs`, PoP si t=4).
- **Shop P1:** CRUD de direcciones en checkout TM (GraphQL + FUC opcional), QR visual (`react-native-qrcode-svg`) en `TransfermovilPayModal`, deep link `product/:id` (`kmcero://` / https + App Links → modal de producto).
- **Cap. 04 nativos/media:** cliente SSE (`/api/notifications/stream` + ack) con backoff, notificaciones locales + registro local de Expo Push Token (sin POST al backend: endpoint aún PROPUESTA), upload avatar (`POST /api/upload-image` + `updateProfile`), Sentry gated por `EXPO_PUBLIC_SENTRY_DSN`, i18n es/en (`expo-localization`).
- **Cap. 05 entornos/red:** docs LAN/emulador/túnel/prod, cleartext Android solo si `APP_ENV≠production`, PoP origin alineado, force-update cliente (`GET /api/app/version` fail-open + UI soft/hard), refresh/x-cs silent/push gated (requieren backend).
- **Cap. 06 seguridad/CI/ops:** checklist hardening (Hermes, R8/ProGuard, TLS ≥2 pins, bypass prod bloqueado), CI GitHub Actions (`tsc`+`jest`+secrets), perfiles EAS + notas OTA, runbook troubleshooting.

## Qué incluye (capítulo 02)

- Login / registro con captcha SVG (`react-native-svg`) + mutaciones opacas
- Google OAuth (`expo-auth-session` → `POST /api/auth/google`)
- Forgot / reset password, ban / registration / access-block status
- Verify email (GraphQL + deep link `kmcero://` / https)
- Sesión en `expo-secure-store` (JWT + humanPass); logout `DELETE /api/auth/session`
- Attest **app-key** + PoP (módulo nativo; no Expo Go); **app-hmac** solo fallback local/legacy
- TLS pinning Android vía config plugin (pins desde env; requiere EAS build)

## Cómo correr

```bash
cp .env.example .env
# Rellena solo variables públicas (API, Google, TLS…). Ver sección Despliegue.
# Expo Go local: APP_ENV=development y, si hace falta, EXPO_PUBLIC_DEV_* de emergencia
# Usa SOLO npm (no pnpm). Si node_modules está corrupto: bórralo y npm install de nuevo.
npm install
npm start
```

- **Expo Go:** solo UI / emergencia con `APP_ENV=development` + backend en modo legacy/`app-hmac`. **No** hay PoP nativo ni TLS pinning.
- **EAS production / development client:** obligatorio para PoP (`app-key` t=4), cert SHA-256 nativo y pinning.

Tras un `npm install` OK:

```bash
npx tsc --noEmit
npx jest
# o el pipeline local completo:
npm run ci
```

## Despliegue / EAS Secrets

### Por qué `EXPO_PUBLIC_*` es visible en el APK

Expo/Metro sustituye `process.env.EXPO_PUBLIC_*` en tiempo de bundling. Esas cadenas quedan **dentro del JavaScript** del binario: cualquiera puede extraerlas del APK/IPA. Por eso el HMAC de bootstrap **no** usa prefijo `EXPO_PUBLIC_` y **no** va en `.env` de producción.

### Qué va en `.env` vs EAS Secrets

| Variable | Dónde | Notas |
| --- | --- | --- |
| `APP_ENV` | `.env` local y/o `eas.json` → `env` del perfil | Solo plugins nativos en build (cleartext, pinning). Los perfiles EAS fijan `development` / `preview` / `production`. |
| `EXPO_PUBLIC_APP_ENV` | `.env` local y/o `eas.json` → `env` del perfil | Mismo valor que `APP_ENV`: es el único que ve el JS (fallbacks dev, Sentry `environment`). Si falta → `production`. `check:secrets` exige `production` en perfiles production. |
| `EXPO_PUBLIC_API_BASE_URL` | `.env` (y env de build si hace falta) | Pública. Va al bundle JS. |
| `EXPO_PUBLIC_POP_ORIGIN` | `.env` | Pública. Debe = `APP_POP_ORIGIN` del servidor. |
| `EXPO_PUBLIC_APP_PACKAGE_ID` | `.env` | Pública. p. ej. `cu.cupet.isp.kmcerocliente` |
| `EXPO_PUBLIC_APP_VERSION_NAME` / `_CODE` / `_CHANNEL` | `.env` | Públicas. Identidad de build / attest. |
| `EXPO_PUBLIC_OFFICIAL_UA_TOKEN` | `.env` | Pública. Subcadena UA oficial. |
| `EXPO_PUBLIC_GOOGLE_*_CLIENT_ID` | `.env` | Client IDs **públicos** de Google Cloud. |
| `EXPO_PUBLIC_ENABLE_TLS_PINNING` / `TLS_PIN_HOST` | `.env` / `eas.json` | Públicas. Preview/prod EAS ponen pinning `true`. |
| `EXPO_PUBLIC_TLS_PINS` | `.env` local o **EAS Secret/env** | ≥2 SPKI base64. Obligatorio si pinning ON (si no, prebuild falla). |
| `EXPO_PUBLIC_SENTRY_DSN` | `.env` o **EAS Secrets** → env de build | DSN público de Sentry (no es secreto de API). Sin valor → telemetría desactivada. |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | `.env` (opcional) | Si `true`, intenta `POST/DELETE /api/notifications/push-token` (PROPUESTA §7.5; fail-soft). |
| `EXPO_PUBLIC_ENABLE_AUTH_REFRESH` | `.env` (opcional, default true) | Solo actúa si hay `refreshToken` en SecureStore (PROPUESTA §7.2). |
| `EXPO_PUBLIC_ENABLE_SILENT_HUMAN_PASS_RENEW` | `.env` (opcional) | Si `true` + PoP t=4, prueba `{ silent: true }` en renew (PROPUESTA §7.3). |
| `KMCERO_BOOTSTRAP_HMAC` | **EAS Secrets** (no `.env` de prod) | Secreto. `build.gradle` / `withBootstrapHmac` → BuildConfig / Info.plist. Mismo valor que `OFFICIAL_APP_HMAC_CURRENT_KEY` del servidor. |
| `KMCERO_BOOTSTRAP_KID` | **EAS Secrets** (opcional) | Default nativo `legacy`. Debe estar en `hmacKids` del challenge. |
| `EXPO_PUBLIC_DEV_*` | Solo `.env` local con `APP_ENV=development` | Emergencia / Expo Go. **Bloqueados** si `APP_ENV=production`. |

### Cómo crear el secret en EAS

Desde la raíz del proyecto (logueado en la cuenta del proyecto):

```bash
npx eas-cli login
npx eas-cli secret:create --scope project --name KMCERO_BOOTSTRAP_HMAC --value "TU_VALOR_DEL_SERVIDOR" --type string
```

Opcional (kid; si no se define, el nativo usa `legacy`):

```bash
npx eas-cli secret:create --scope project --name KMCERO_BOOTSTRAP_KID --value "legacy" --type string
```

En la web: [expo.dev](https://expo.dev) → tu cuenta/org → proyecto **kmcero-app** → **Secrets**.

No inventes el valor: cópialo del backend (`OFFICIAL_APP_HMAC_CURRENT_KEY` / kid correspondiente). No uses prefijo `EXPO_PUBLIC_`.

### Cómo llega el secret al binario

1. En el build de EAS, el entorno tiene `KMCERO_BOOTSTRAP_HMAC` (y opcionalmente `KMCERO_BOOTSTRAP_KID`).
2. El plugin `plugins/withBootstrapHmac.js` (declarado en `app.json`) lo inyecta:
   - **Android:** también `modules/kmcero-keystore/android/build.gradle` lee `System.getenv("KMCERO_BOOTSTRAP_HMAC")` → `BuildConfig.KMCERO_BOOTSTRAP_HMAC`.
   - **iOS:** claves `KmceroBootstrapHmac` / `KmceroBootstrapKid` en Info.plist.
3. El MAC se calcula **en nativo** (`kmcero-keystore`); el JS no recibe el secreto.

Por eso hace falta **`eas build`** (o prebuild + build nativo). **Expo Go no inyecta** estos secrets al módulo nativo.

### Orden recomendado de despliegue

1. Copia `.env.example` → `.env` y rellena solo variables **públicas** (`APP_ENV=production`, API, Google, TLS…).
2. Crea EAS Secrets: `KMCERO_BOOTSTRAP_HMAC` (+ opcional `KMCERO_BOOTSTRAP_KID`).
3. En el backend: registra/actualiza **AppBuild** (package, versionName/versionCode, canal, pins/HMAC kids) alineado con las vars públicas y el kid.
4. Build:

```bash
npx eas-cli build -p android --profile preview         # APK interno; APP_ENV=preview
npx eas-cli build -p android --profile production      # AAB Play; APP_ENV=production
npx eas-cli build -p android --profile production-apk  # APK Apklis / CDN (mismo env prod)
# Opcional: development client
npx eas-cli build -p android --profile development
```

**Antes de distribuir** un binario nuevo: registrar `(packageId, certSha256, versionCode, channel)` como `AppBuild=ACTIVE` en el admin KM CERO. Si `APP_INSTALLATION_MODE=enforce` y olvidas este paso, nadie atestará.

Submit (cuando haya cuentas de store configuradas):

```bash
npx eas-cli submit -p android --profile production
# npx eas-cli submit -p ios --profile production
```

### EAS Update (OTA) — qué sí / qué no (06 §9.3)

`expo-updates` está instalado; `app.json` usa `runtimeVersion.policy = appVersion` y canales en `eas.json` (`development` / `preview` / `production`). Configurar una vez antes del primer build prod:

```bash
npx eas-cli update:configure   # ya reflejado en app.json (url u.expo.dev + runtimeVersion)
```

| Va por OTA (JS/assets) | No va por OTA (exige build nativo) |
| --- | --- |
| Textos i18n, pantallas, lógica de pago/poll | TLS pins (`network_security_config`) |
| Ajustes de UI / Query / telemetría scrub | Módulo Keystore / PoP / attest nativo |
| Flags `EXPO_PUBLIC_*` no nativos del bundle | `versionCode` / permisos / plugins nativos |
| | HMAC bootstrap (`KMCERO_BOOTSTRAP_*`) |

- **Nunca** publiques HMAC bootstrap / secretos vía OTA (el `.hbc` es extraíble).
- Tras cambiar pins, plugins o Keystore: subir `version` en `app.json` y publicar AAB nuevo.

```bash
# Solo JS/assets compatibles con el runtimeVersion del binario instalado:
npx eas-cli update --channel production --message "fix shop copy"
```

### Checklist post-build

- [ ] El APK/AAB se instaló fuera de Expo Go (dev client / preview / production).
- [ ] Login/registro llega al API correcto (`EXPO_PUBLIC_API_BASE_URL`).
- [ ] Attest app-key / PoP no falla por “falta KMCERO_BOOTSTRAP_HMAC” (secret inyectado).
- [ ] `KMCERO_BOOTSTRAP_KID` (o `legacy`) está en `hmacKids` del challenge del servidor.
- [ ] No hay `EXPO_PUBLIC_DEV_*` ni bypass en el build de producción (`APP_ENV=production`).
- [ ] TLS pinning `true` con ≥2 pins SPKI actualizados (`EXPO_PUBLIC_TLS_PINS` en EAS).
- [ ] `AppBuild` ACTIVE registrado antes de distribuir.

## Variables de entorno (referencia rápida)

Copia `.env.example` → `.env`. **No inventes secretos ni Client IDs.** Detalle de secretos: sección anterior.

### Google Client IDs

1. Google Cloud Console → APIs y servicios → Credenciales.
2. Crea OAuth Client **Web** (id_token) y, si aplica, **Android** / **iOS**.
3. Pégalos en `.env`. Sin ellos el botón Google muestra aviso y no inicia el flujo.

### TLS pinning (Android) y rotación

El pinning valida el hash **SPKI SHA-256** del certificado del host en la capa nativa Android (`network_security_config` vía `plugins/withSslPinning.js`).

- Flag **off** → la app arranca sin pinning (Expo Go / túneles).
- Flag **on** y **sin pins** → error claro al arrancar / en prebuild.
- Flag **on** con pins → hace falta **EAS build** (o `prebuild`); **no aplica en Expo Go**.
- `EXPO_PUBLIC_TLS_PIN_EXPIRATION=YYYY-MM-DD` (opcional): el plugin avisa/falla si el pin-set ya caducó. Rota **antes** de esa fecha.

**Rotación (leaf + backup):**

1. Obtén el pin del cert actual y del siguiente (backup) con OpenSSL (abajo).
2. Actualiza `EXPO_PUBLIC_TLS_PINS` en EAS Secrets/env (orden: leaf, backup).
3. Actualiza `EXPO_PUBLIC_TLS_PIN_EXPIRATION` a la nueva fecha de caducidad del leaf.
4. Publica un **build nativo** (OTA no cambia pins). Mantén el backup del leaf anterior hasta que todos los clientes se actualicen.

Obtener un pin (OpenSSL):

```bash
openssl s_client -connect www.kmcero.cu:443 -servername www.kmcero.cu </dev/null 2>/dev/null \
  | openssl x509 -pubkey -noout | openssl pkey -pubin -outform DER \
  | openssl dgst -sha256 -binary | openssl enc -base64
```

### Alcance de lanzamiento: Android primero — iOS fuera de alcance

El primer release de tienda es **Android (Play Store)**. iOS queda fuera de este lanzamiento. Para un IPA futuro faltaría al menos:

- TLS pinning iOS (`NSPinnedDomains` / TrustKit) — hoy solo Android.
- App Attest / DeviceCheck (equivalente a Play Integrity / attest app-key).
- Stub / lectura nativa del SHA del certificado de firma iOS (hoy `getSigningCertSha256Hex` es Android).
- Client ID OAuth iOS + Associated Domains verificados en Apple Developer.
- Perfil EAS `ios` + certificados/provisión y submit a App Store Connect.

### Transfermóvil en dispositivo

`Linking.openURL('intent://…')` suele fallar en RN/Expo. La app usa `expo-intent-launcher` hacia `cu.etecsa.cubacel.tr.tm` (acción `SEND` + texto del payload) y, si falla, el sitio web.

**Prueba manual en físico con TM instalada:** checkout → QR → «Abrir Transfermóvil» → debe abrirse la app ETECSA con el payload; si no está instalada, cae a `https://www.transfermovil.cu`.

### Cuenta / Play Store

- Política de privacidad: `EXPO_PUBLIC_PRIVACY_POLICY_URL` (pantalla Cuenta).
- Borrado de cuenta: UI en `AccountScreen` + `EXPO_PUBLIC_ACCOUNT_DELETION_URL` (web). Guía 01 **no** tiene endpoint de borrado; propuesta: `deleteMyAccount` / `DELETE /api/account` con confirmación y `authVersion++`.

## Attest: app-key por defecto

| Situación | Modo |
| --- | --- |
| EAS build + nativo + challenge ≠ `legacy-app-hmac` | **app-key (t=4)** + PoP en cada request |
| Servidor anuncia `purpose=legacy-app-hmac` | app-hmac (t=3); MAC desde nativo si hay BuildConfig |
| Expo Go / sin módulo nativo | app-hmac solo si `APP_ENV≠production` + `EXPO_PUBLIC_DEV_*`; en prod error claro (“requiere EAS build”) |

## Cómo probar auth

1. Configura `.env` (prod: API + Google; `KMCERO_BOOTSTRAP_HMAC` solo en EAS Secrets). Local: `APP_ENV=development` + `EXPO_PUBLIC_DEV_*` si aplica.
2. Arranca contra un backend con meta/attest activos (`APP_INSTALLATION_MODE=shadow|enforce` para app-key).
3. **Login:** correo + contraseña + captcha SVG → shop (o verificar email si `emailVerified=false`).
4. **Captcha incorrecto / `CLIENT_OUT_OF_SYNC`:** la UI pide un captcha nuevo (no reintenta sola).
5. **Registro:** comprueba `registration-status`; misma captcha; política ≥8 + letra + dígito.
6. **Google:** botón en login/registro → id_token/`access_token` → `/api/auth/google`.
7. **Recuperar:** captcha + forgot-password; abre deep link / pega token en nueva contraseña.
8. **Verify email:** deep link `kmcero://verificar-email?token=…` o https `www.kmcero.cu/verificar-email?token=…`.
9. **Logout:** ShopHeader → Cerrar sesión → `DELETE /api/auth/session` + SecureStore.
10. **401:** interceptor consulta `ban-status` y navega a suspendida o unauthorized.

## Pendientes de seguridad

| Ítem | Estado |
| --- | --- |
| HMAC bootstrap visible en bundle vía `EXPO_PUBLIC_DEV_APP_HMAC` | **Resuelto** — en prod el secreto va a nativo (`KMCERO_BOOTSTRAP_HMAC` → BuildConfig/Info.plist); MAC en nativo; `EXPO_PUBLIC_DEV_*` deshabilitados si `APP_ENV=production` |
| certSha256 hardcodeado en JS en prod | **Resuelto** — `getSigningCertSha256Hex()` nativo (Android) |
| Bypass attest en prod | **Resuelto** — nunca se envía si `APP_ENV=production` |
| Camino por defecto app-hmac | **Resuelto** — default app-key + PoP cuando hay nativo |

## Capítulo 06 — seguridad, testing, CI/CD y operación

### Checklist técnico (cliente)

| Ítem | Estado |
| --- | --- |
| SecureStore `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY` (JWT, x-cs, x-dp, refresh) | Operativo |
| Llave PoP no exportable (`kmcero-keystore`) | Operativo (EAS build) |
| TLS pinning Android ≥2 pins SPKI | Operativo (`withSslPinning` + assert en arranque) |
| TLS pinning iOS (TrustKit / NSPinnedDomains) | **Pendiente** — no implementado aún |
| Hermes | Operativo (`jsEngine: hermes`) |
| R8/ProGuard + shrink + keep `expo.modules.**` / `cu.cupet.isp.keystore.**` | Operativo (`expo-build-properties`) |
| Secretos backend fuera de `EXPO_PUBLIC_*` | Operativo (docs + `npm run check:secrets`) |
| Bypass / `EXPO_PUBLIC_DEV_*` bloqueados en production | Operativo |
| Rotación HMAC / revocación AppBuild | **Documentado** (acción en backend/admin) |

### Testing y CI

```bash
npm run typecheck          # tsc --noEmit
npm test                   # Jest (w0, meta, headers, TLS, PoP, shop, …)
npm run check:secrets      # configs versionadas sin secretos prohibidos
npm run ci                 # secrets + typecheck + jest
```

- GitHub Actions: `.github/workflows/ci.yml` en PR/push a `main`/`master`.
- Maestro (E2E manual): `.maestro/login-and-shop.yaml` — **no** en CI. Limitación: captcha SVG; en test usar `CAPTCHA_DEV_EXPOSE_ANSWER` + `testID`s (`login-email`, `login-submit`, `shop-header-cart`, …).

### Runbook corto (síntoma → qué mirar)

| Síntoma | Qué revisar en la app |
| --- | --- |
| HTTP `403` vacío | UA híbrido Chrome + `OFFICIAL_APP_UA`; sin `okhttp`/`Dart`; PoP t=4 (reloj, origin, body hash) |
| Catálogo `OUT` / demora 4–12 s | Poison operativo: faltan `Sec-Fetch-*` / `sec-ch-ua` o UA incompleto (`buildHeaders`) |
| `404` en captcha/sync/attest/pay | Invalidar `metaStore` y reintentar 1× con path de `po[]` |
| Attest `400` | `AppBuild` ACTIVE + keys opacas `meta.keys[]` + HMAC nativo / kid |
| `CLIENT_OUT_OF_SYNC` | Renovar `x-cs` + nuevo `cx`/`pi`; ops vía `meta.ops[]` |
| Captcha `BAD_USER_INPUT` | Nuevo `GET captcha` (id de un solo uso); mismo UA/IP |
| `crypto.subtle` undefined en LAN http | Usar `wrapW0` JS (ya no depende de SubtleCrypto) |

### Incidentes (cliente → backend)

1. **HMAC bootstrap filtrado:** rotar kid/key en servidor, DRAINING→REVOKED del `AppBuild`, forzar update.
2. **APK falsa:** reportar `packageId`/`certSha256`/UA; bloquear en Redis / enforce instalación.
3. **Granja de cuentas:** enforce purchase-intent + bans (panel admin).
4. **`JWT_SECRET` servidor:** rotar secretos server-side; apps re-atestan y re-login.

Sentry: solo si hay `EXPO_PUBLIC_SENTRY_DSN`; scrub de `Authorization` / `x-cs` / `x-dp*`. Sin DSN = telemetría off.

## Arranque de la app (sesión)

1. Splash mientras cargan fuentes + `AuthProvider` hidrata JWT/user desde SecureStore (y opcionalmente `me`).
2. Force-update: `resolveVersionGate()` (mínimo local + `GET /api/app/version` fail-open) → pantalla soft/hard si aplica.
3. Deep link inicial (`verificar-email` / reset-password / `product/:id`) tiene prioridad.
4. Sin sesión → `login`. Banned → `cuentaSuspendida`. Sesión sin email verificado → `verificarEmail`. OK → `shop`.
5. Banner no bloqueante «Sin conexión» (NetInfo). Los fallos de red en HTTP siguen siendo `ApiError` `NETWORK_ERROR`.
6. 401 autenticado: intento de refresh (si hay token) → si falla, `ban-status` → banned o unauthorized. Logout voluntario → login.

## Capítulo 05 — entornos de red y propuestas backend

### §6 Entornos de red (implementado en cliente)

| Escenario | `EXPO_PUBLIC_API_BASE_URL` | Notas |
| --- | --- | --- |
| Android Emulator | `http://10.0.2.2:3000` | `10.0.2.2` = localhost del PC. Cleartext OK si `APP_ENV≠production`. |
| iOS Simulator | `http://localhost:3000` | Loopback del Mac. |
| Dispositivo LAN | `http://<IP_LAN>:3000` | Abrir puerto 3000. `wrapOpaqueW0` no exige SubtleCrypto. |
| Túnel / OAuth | `https://<sub>.trycloudflare.com` | TLS pinning off. `EXPO_PUBLIC_POP_ORIGIN` = `APP_POP_ORIGIN` del server. |
| Producción | `https://www.kmcero.cu` | Cleartext **false**. Sin bypass. |

- **Cleartext Android:** plugin `withSecurityNetworkConfig.js` → `usesCleartextTraffic=true` solo si `APP_ENV≠production`. En production queda `false`. `withSslPinning` (si está ON) fuerza cleartext off + `networkSecurityConfig`.
- **PoP:** `EXPO_PUBLIC_POP_ORIGIN` debe coincidir con `APP_POP_ORIGIN` / `NEXT_PUBLIC_APP_URL` del backend.
- **CORS / Expo Web:** nativo no necesita CORS. Expo Web (`localhost:8081` → API `:3000`) **sí** necesita `ALLOWED_CORS_ORIGINS` en el backend (PROPUESTA §7.8). La app nativa no lo requiere.

### §7 Propuestas backend — qué hace el cliente hoy

| Ítem | Cliente | Backend |
| --- | --- | --- |
| **7.1** `GET /api/app/version` | Stub tipado + llamada fail-open + UI soft/hard + mínimo local | **Requiere** endpoint + `AppReleasePolicy` |
| **7.2** Refresh tokens | Guarda `refreshToken` si viene; `tryRefreshJwt` / 401 retry gated | **Requiere** `POST /api/auth/refresh` + emisión en login |
| **7.3** Silent `x-cs` | Flag + `{ silent: true }` con PoP t=4; fallback captcha | **Requiere** renew sin SVG si t=4 limpio |
| **7.4** Nginx Bearer | N/A (infra) | **Requiere** map Authorization en nginx |
| **7.5** Push remoto | Flag → POST/DELETE push-token fail-soft; token local siempre | **Requiere** endpoint + Expo Push/FCM |
| **7.6** iOS Attest / Play Integrity | N/A | **Requiere** backend |
| **7.7** App Links `.well-known` | Cliente ya tiene intentFilters + associatedDomains | **Requiere** `assetlinks.json` + AASA en el dominio |
| **7.8** CORS Expo Web | Documentado | **Requiere** `ALLOWED_CORS_ORIGINS` |

### Checklist App Links / Universal Links (servidor)

- [ ] Publicar `https://www.kmcero.cu/.well-known/assetlinks.json` con `package_name` + SHA-256 del cert de release.
- [ ] Publicar `apple-app-site-association` (`Content-Type: application/json`) con Team ID + paths `/product/*`, `/verificar-email`, `/orders/*`.
- [ ] Verificar `autoVerify` / Associated Domains en un build EAS (no Expo Go).

## Capítulo 04 — hecho en esta pasada

| Área | Estado | Notas |
| --- | --- | --- |
| Direcciones checkout | Hecho | CRUD GraphQL + FUC en `CheckoutTmModal` / `AddressFormModal` |
| QR Transfermóvil | Hecho | `react-native-qrcode-svg` en `TransfermovilPayModal` |
| Deep link `product/:id` | Hecho | `parseDeepLink` + App Links en `app.json` → `ShopScreen` abre modal |
| SSE | Hecho | `src/lib/notifications/sseClient.ts` (XHR + backoff + ack + invalidación Query) |
| Push Expo | Parcial | Permisos + token local + handlers; **sin** registro backend (PROPUESTA) |
| Upload | Hecho | `src/api/upload.ts` + avatar en `ShopHeader` → `updateProfile` |
| Sentry | Hecho | `initTelemetry()` si hay `EXPO_PUBLIC_SENTRY_DSN`; scrub de headers sensibles |
| i18n | Hecho | `src/i18n` es/en + `expo-localization`; auth/shop/checkout/errores |

### Flujos a probar manualmente

1. Login → SSE arranca (JWT); logout/401 corta el stream.
2. Checkout TM: CRUD dirección → pay → QR → poll status.
3. Abrir `kmcero://product/<id>` o `https://www.kmcero.cu/product/<id>` → modal producto.
4. Cuenta: tap avatar → privacidad / borrado; long-press avatar → galería → `upload-image` + `updateProfile`.
5. Con `EXPO_PUBLIC_SENTRY_DSN` en build EAS: errores llegan a Sentry sin JWT/x-cs/x-dp.
6. Pago incierto / kill app durante TM: al reabrir, Mis pedidos / QR restaurados desde SecureStore; retomar solo con `pay-session`.

## Pendientes reales (backend / infra) — capítulos 05–06

- `GET /api/app/version` (+ política Prisma) — cliente listo (fail-open); **requiere backend**.
- `POST /api/auth/refresh` + `refreshToken` en login/Google — cliente gated; **requiere backend**.
- Silent `human-pass/renew` con `{ silent: true }` + PoP t=4 — cliente gated; **requiere backend**.
- `POST/DELETE /api/notifications/push-token` + envío Expo Push/FCM — cliente gated; **requiere backend**.
- Nginx: reconocer `Authorization: Bearer` en rate-limit GraphQL (§7.4).
- `.well-known/assetlinks.json` + AASA (§7.7).
- CORS `ALLOWED_CORS_ORIGINS` si se usa Expo Web (§7.8).
- Módulo nativo PoP/Keystore + TLS pinning Android: ya en repo; requieren **EAS build** + pins reales en EAS Secrets.
- **TLS pinning iOS** (TrustKit / `NSPinnedDomains`) — pendiente en cliente.
- Pins SPKI reales de `www.kmcero.cu` (leaf + backup) en EAS — **operativo el mecanismo**; faltan valores de producción en el proyecto.
- Registrar `AppBuild` ACTIVE y rotación HMAC — **acción backend/admin**, no código app.
- Maestro E2E en CI — solo plantilla local (necesita emulador + backend test).

## Limitaciones

| Capacidad | Expo Go | EAS dev/preview/prod |
| --- | --- | --- |
| Login/registro captcha + SecureStore | Solo si `APP_ENV≠production` + hmac/bypass | Sí |
| Google OAuth | Parcial (redirect) | Recomendado |
| PoP / app-key Keystore | No | Sí (`kmcero-keystore`) |
| TLS pinning nativo | No | Sí (flag + pins) |
| HMAC bootstrap sin filtrar a JS | No (usa DEV_* local) | Sí (BuildConfig / Info.plist) |
| Offline banner / Query | Sí (JS) | Sí |

## Diseño

Paleta, tipografías (Exo + Molgan) y layout tomados del handoff visual; este trabajo cablea funcionalidad sin rediseñar.
