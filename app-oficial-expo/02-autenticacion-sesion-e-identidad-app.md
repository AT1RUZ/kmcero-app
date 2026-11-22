# 3. Autenticación y sesión & 4. Identificación de la app oficial y anti-abuso

---

## 3. Autenticación y sesión: flujo completo y ciclo de vida

### 3.1 Los tres tokens independientes de una sesión móvil

En este backend **no basta** con un solo JWT de usuario. Una sesión operativa completa de la app oficial maneja tres credenciales complementarias con tiempos de vida y propósitos distintos:

| Credencial | Header | Cómo se obtiene | TTL actual (`[EXISTENTE]`) | Para qué sirve |
| --- | --- | --- | --- | --- |
| **Device-Pass (`dp`)** | `x-dp` | `GET` → `POST` al endpoint de `attest` (`paths[po[0/1]]`) | `3600 s` (`DEVICE_PASS_TTL_SEC`, máx. `86400 s`; `600 s` si está degradado) | Acredita que la petición proviene de la app oficial (`c=2`) y, en `t=4`, vincula el `installationId` y la clave pública EC P-256 (`cnf.jkt`). |
| **JWT de sesión (`token`)** | `Authorization: Bearer <token>` | Login (`ops[0]`), Registro (`ops[1]`) o `POST /api/auth/google` | **`24 h`** fijo (`lib/auth-jwt.ts`) | Identifica al usuario (`userId`, `email`, `role`, `authVersion`). |
| **Human-Pass (`humanPass`)** | `x-cs` | Devuelto junto con `token` en login/registro/Google, o renovado vía `POST paths[po[5]]` | `3600 s` (`HUMAN_PASS_TTL_SEC`; puede decaer a `1200 / 600 / 300 s` por `HUMAN_PASS_RELOGIN_DECAY` si se abusa del re-login) | Autoriza operaciones críticas de compra/pago y actúa como **clave simétrica `w0.`** para cifrar/descifrar payloads de `sync`, `purchase-intent`, `addToCart`, `createOrder` y `pay`. |

> **Brecha importante detectada en el código real (`[PROPUESTA]`):**  
> Actualmente **NO existe un mecanismo de Refresh Token** en `lib/auth-jwt.ts` ni un endpoint `/api/auth/refresh`. Cuando el JWT expira a las **24 horas** (o cuando `authVersion` cambia por reseteo de contraseña), la app debe pedir al usuario iniciar sesión nuevamente (con contraseña + captcha SVG o Google OAuth). Ver la sección 7 del capítulo [`05-entornos-red-y-cambios-backend.md`](./05-entornos-red-y-cambios-backend.md) para el diseño propuesto de refresh tokens móviles.

---

### 3.2 Diagrama de secuencia completo (arranque → login → compra)

```mermaid
sequenceDiagram
  autonumber
  participant App as App Expo (TypeScript)
  participant KS as Keystore / SecureStore
  participant API as Backend KM CERO

  App->>API: GET /api/client/meta
  API-->>App: { p: "w0...." } (descifrado con OPAQUE_ALIAS_TRANSPORT_KEY)

  Note over App,API: Atestación (app-key t=4 recomendado, o app-hmac t=3)
  App->>API: GET /api/client/{paths[po[0]]} (UA + headers navegador)
  API-->>App: { [keys.nonce]: "...", purpose, hmacKids, attestationPolicy }
  App->>KS: Generar/cargar par EC P-256 + firmar KM-CERO-ENROLL/1
  App->>API: POST /api/client/{paths[po[1]]} ({ [keys.app]: { ... } })
  API-->>App: { [keys.dp]: "JWT_DP", installationId, keyId }
  App->>KS: Guardar dp + metadata de instalación

  Note over App,API: Login con Captcha SVG (siempre en producción)
  App->>API: GET /api/client/{paths[po[6]]}?purpose=login (+ x-dp + PoP)
  API-->>App: { captchaId, svg }
  App->>App: Mostrar SVG al usuario; cifrar payload con k = captchaId (w0.)
  App->>API: POST /api/graphql -> mutation { [ops[0]](e: { p, k }) }
  API-->>App: { data: { [ops[0]]: { p: "w0...." } } }
  App->>KS: Descifrar con k -> guardar token (24h) + humanPass (1h)

  Note over App,API: Flujo protegido de carrito / checkout
  App->>API: POST /api/client/{paths[po[4]]} (x-cs, p=w0.{productId, quantity})
  API-->>App: { p: w0.{ needed, pi } }
  App->>API: GET /api/client/{paths[po[2]]} (x-cs)
  API-->>App: { p: w0.<challenge ALTCHA PBKDF2> }
  App->>App: Resolver PBKDF2 (60..180 iters) -> cifrar cx con x-cs
  App->>API: POST /api/graphql -> mutation { [ops[2]](e: { p: w0.{..., cx, pi} }) }
  API-->>App: { data: { [ops[2]]: { p: w0.{ cart, job } } } }
```

---

### 3.3 Registro, verificación de correo, Google OAuth y recuperación

1. **Registro (`ops[1]` / `x9f2b`):**
   - Primero conviene consultar `GET /api/auth/registration-status` para saber si el administrador tiene habilitado el registro (`registrationEnabled`).
   - En registro por contraseña solo se admiten roles `BUYER` o `SELLER` (nunca `ADMIN`/`DISPATCHER`/`SUPPORT`).
   - Política de contraseña (`lib/password-policy.ts`): mínimo **8 caracteres**, al menos **1 letra** y al menos **1 dígito**.
   - **Protección contra correos abusivos (`lib/security/email-sanctions.ts`):** El backend rechaza alias con `+` (`nombre+tag@gmail.com`) y dominios desechables, pudiendo sancionar/banear automáticamente la cuenta o dispositivo (`ACCOUNT_BANNED`).
2. **Verificación de correo (`emailVerified`):**
   - Toda cuenta nueva inicia con `emailVerified: false`.
   - Aunque el login devuelve `token` + `humanPass`, las consultas de pedidos (`myOrders`), carrito (`myCart`, `x3c8d`), direcciones (`myAddresses`, `createAddress`) y checkout (`client/pay`, `checkout/laberinto`) responden **`FORBIDDEN`** (`"Debes verificar tu correo electrónico antes de continuar."`) hasta que `emailVerified` sea `true`.
   - Flujo en Expo: al detectar `EmailNotVerifiedError` o `user.emailVerified === false`, mostrar pantalla de verificación con botón para `resendVerificationEmail`, polling o pull-to-refresh de `verificationEmailStatus`, y soporte de deep link para capturar `?token=...` y llamar a la mutación `verifyEmail(token)`.
3. **Google OAuth (`POST /api/auth/google`):**
   - Acepta `{ credential }` (ID Token obtenido con `@react-native-google-signin/google-signin` o `expo-auth-session`) o `{ access_token }`, más `mode: "login" | "register"`.
   - Requiere `x-dp` válido y PoP si `dp` es `t=4`.
   - Devuelve `{ token, humanPass, user }` en claro sobre TLS.
4. **Recuperación de contraseña:**
   - Solicitud: `GET captcha?purpose=login` → `POST /api/auth/forgot-password` con `{ email, svgCaptchaId, svgCaptchaAnswer, mobile: true }`.
   - Restablecimiento: `POST /api/auth/reset-password` con `{ token, newPassword }` (invalida sesiones activas al incrementar `authVersion`).

---

### 3.4 Diferencias clave: Web (cookies) vs. Móvil (`expo-secure-store`)

| Aspecto | Frontend Web (`tienda-virutal`) | App Oficial Expo (React Native) |
| --- | --- | --- |
| **Almacenamiento de `token` JWT** | Cookie `HttpOnly`, `SameSite=strict` puesta mediante `POST /api/auth/session`. | **`expo-secure-store`** (Keystore AES-GCM en Android / Keychain en iOS). Se envía en `Authorization: Bearer <JWT>`. |
| **Almacenamiento de `x-cs` y `x-dp`** | Memoria / `sessionStorage` + estado React (no persistente entre instalaciones). | `expo-secure-store` (y en `t=4`, la llave privada EC P-256 vive en el Keystore / Secure Enclave nativo, nunca en JS). |
| **Llamada a `/api/auth/session` (`POST`)** | Obligatoria tras login para que SSR y Nginx vean `$cookie_token`. | **No necesaria** en Android/iOS nativo (solo útil si compilas target **Expo Web**). |
| **Cierre de sesión (`logout`)** | Llama mutación `logout` + `DELETE /api/auth/session`. | Llamar **`DELETE /api/auth/session` con `Authorization: Bearer`** + borrar `token` y `x-cs` de `SecureStore`. Hacerlo llama a `noteLogout(userId)` en el servidor para no disparar la penalización de `HUMAN_PASS_RELOGIN_DECAY`. |
| **Bucket de rate-limit Nginx (`/api/graphql`)** | Usa `$cookie_token` → entra en `graphql_auth` (`25 req/s`, burst `50`). | **Brecha actual:** sin `$cookie_token`, Nginx solo ve ausencia de cookie y aplica `graphql` (`8 req/s`, burst `15`). Ver solución en [`05-entornos-red-y-cambios-backend.md`](./05-entornos-red-y-cambios-backend.md). |
| **Captcha SVG en login** | Siempre obligatorio (`NODE_ENV=production`). | **También obligatorio en producción** aunque envíes `mobile: true` (`mobile: true` solo omite captcha si `NODE_ENV !== 'production'`). |

---

### 3.5 Manejo de expiración, errores 401/403, `CLIENT_OUT_OF_SYNC` y baneos

1. **Expiración de `x-dp` (`DEVICE_PASS_TTL_SEC` = 1 h por defecto):**
   - No requiere intervención del usuario. El interceptor HTTP de Expo re-ejecuta `GET attest` → `POST attest` (bajo un *mutex* / cola única anti-carrera) y reintenta la petición original.
2. **Expiración de `x-cs` (`humanPass`, TTL base 1 h) o error `CLIENT_OUT_OF_SYNC` al comprar:**
   - **No hagas re-login silencioso ni cierres la sesión del usuario.**
   - Si el error ocurre en `sync`, `purchase-intent`, `addToCart` o `pay`:
     1. Refrescar `meta` (`GET /api/client/meta`).
     2. Verificar si `x-dp` está próximo a caducar; si sí, re-atestar.
     3. Si `x-cs` expiró (puedes leer el claim `exp` del JWT localmente antes de enviar la petición), abrir un modal ligero de verificación humana (`GET captcha?purpose=login` → `POST paths[po[5]]` (`humanPassRenew`)). Esto renueva `x-cs` sin tocar el JWT ni activar `HUMAN_PASS_RELOGIN_DECAY`.
     4. Regenerar `pi` (si aplica) y un nuevo `cx` (nunca reusar un `cx` ya enviado).
3. **HTTP `401` / GraphQL `UNAUTHENTICATED`:**
   - Ocurre si el JWT de 24 h expiró, fue revocado por cambio de contraseña (`authVersion`) o el usuario fue desactivado/baneado.
   - Antes de mandar a `/login`, la app puede consultar `GET /api/auth/ban-status` (si aún conserva el token o tras detectar error) para distinguir expiración normal de una cuenta suspendida.
4. **`ACCOUNT_BANNED` o respuesta `banned: true`:**
   - Borrar `token` y `x-cs` locales, mostrar pantalla dedicada con `banReason`, si es `permanent` o `expiresAt`, y enlace al canal de soporte devuelto en `contact`.

---

## 4. Identificación de la app oficial y anti-abuso

### 4.1 Cómo decide exactamente el servidor si eres la app oficial vs. APK abusiva

El repositorio implementa una defensa en **cinco capas acumulativas** (`lib/security/client-signal.ts`, `lib/fingerprint/passive.ts`, `lib/security/risk/pirate-signals.ts`, `lib/security/risk/buyer-degrade.ts` y `lib/attestation/*`). **Un error en cualquiera de ellas puede bloquear la petición o activar silenciosamente el *poison operativo*.**

#### Capa 1: Denylist de `User-Agent` en Edge Middleware (`middleware.ts`)
- Variable `BLOCKED_USER_AGENTS` (por defecto: **`okhttp,Dart`**) + lista dinámica Redis `cupet:ua:blocked`.
- **Consecuencia crítica para React Native:** En Android, la pila estándar de `fetch` / Axios usa **OkHttp**, cuyo `User-Agent` por defecto es `okhttp/4.12.0` si no se sobrescribe explícitamente. Si envías un request sin `User-Agent` personalizado, `middleware.ts` devuelve **`403` con cuerpo vacío** en el acto y registra señal `blocked_ua`.

#### Capa 2: Clasificación `OFFICIAL_APP_UA` + Trampa de `nonWebFlowEvidence` (**CRÍTICO**)
En `lib/security/client-signal.ts`:
- Si el `User-Agent` contiene la subcadena `process.env.OFFICIAL_APP_UA` (ejemplo configurado en el proyecto: `OFFICIAL_APP_UA_KMCERO`), `classifyClient()` etiqueta al cliente como **`app` (`c=2`)**.

**Sin embargo**, `isOfficialAppTrustedRequest()` (`lib/security/risk/buyer-degrade.ts` líneas 42–57) hace esta comprobación adicional:

```
isOfficialAppTrustedRequest =
  (x-dp válido con classification === 'app')
  AND (nonWebFlowEvidence(headers).suspect === false)
```

Y `nonWebFlowEvidence()` (`lib/security/risk/pirate-signals.ts` líneas 115–140) evalúa:
- Si el `User-Agent` **no** coincide con `/mozilla\/|applewebkit|gecko|chrome|safari|firefox|edg\/|opr\//i` → marca **`ua-non-browser` → `suspect = true`**.
- Si el `User-Agent` **sí** parece navegador (ej. trae `Chrome/120`), **pero** faltan `Sec-Fetch-Dest`, `Sec-Fetch-Mode`, `Sec-Fetch-Site` (`no-sec-fetch`) o falta `sec-ch-ua` (`chrome-no-sec-ch-ua`) → también marca **`suspect = true`**.

**Consecuencia práctica:** Si tu app Expo envía únicamente `User-Agent: OFFICIAL_APP_UA_KMCERO/1.0`, pasará `attest` pero **`nonWebFlowEvidence` la marcará como `suspect`**, invalidando la confianza del catálogo y activando el **poison operativo** (`lib/security/risk/apk-operational-poison.ts`):
- Retrasos artificiales en GraphQL de **3,500 ms a 12,000 ms**.
- `stockAvailabilityTier: "OUT"` e `isInStock: false` en detalle de producto, y estado fantasma `AVAILABLE` → `OUT` en listado.
- Conteo inflado de carrito (`myCartItemCount`) y fallos simulados al agregar al carrito (`OUT` o conflicto falso de KM Cero).
- Productos señuelo inactivos inyectados y resultados desordenados.

**Solución verificada en el código (idéntica a `scripts/official-app-add-to-cart.test.ts` y `docs/informes/2026-09/24/app-oficial-peticiones-anti-poison.md`):**  
La app Expo debe fijar una **constante inmutable** en toda la sesión que combine tokens Chrome válidos + el identificador oficial + cabeceras `Sec-Fetch-*` y `sec-ch-ua`:

```http
User-Agent: Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36 OFFICIAL_APP_UA_KMCERO/1.2.0
Accept-Language: es-ES,es;q=0.9
Sec-Fetch-Dest: empty
Sec-Fetch-Mode: cors
Sec-Fetch-Site: same-origin
sec-ch-ua: "Chromium";v="124", "Not-A.Brand";v="99"
sec-ch-ua-mobile: ?1
sec-ch-ua-platform: "Android"
```
*(No incluir `; wv)` ni tokens de WebView como `FBAN`, `Instagram`, `Line/` porque `evaluatePassiveHeaders` los marca como WebView embebida sospechosa).*

Además, `x-dp` guarda el SHA-256 recortado del `User-Agent` en el claim `a`. **Si el `User-Agent` cambia entre `attest` y una llamada GraphQL, `verifyDevicePass` rechaza `x-dp`.**

#### Capa 3: Rotación de endpoints y nombres de operación (`/api/client/meta`)
- `GET /api/client/meta` entrega cada `OPAQUE_ALIAS_ROTATE_SEC` (6 h por defecto; configurable hasta 600 s en producción) nuevos slugs aleatorios para rutas REST (`paths` permutado por `po[]`), mutaciones GraphQL (`ops[]`) y llaves JSON de `attest` (`keys[]` y `sk[]`).
- Para clientes sospechosos, el período de gracia de alias caducados (`APK_POISON_ALIAS_GRACE_SEC`) se fuerza a **`0` segundos**.

#### Capa 4: Atestación `app-hmac` vs. `app-key` (Keystore + PoP `t=4`)
El servidor soporta dos niveles configurados mediante `APP_INSTALLATION_MODE` (`off` | `shadow` | `enforce`) y `APP_LEGACY_HMAC_MODE` (`accept` | `shadow` | `deny`):

| Característica | `app-hmac` (Legacy `t=3`) | `app-key` (Fase 2 `t=4` + PoP) |
| --- | --- | --- |
| **Configuración típica** | `APP_INSTALLATION_MODE=off` o `APP_LEGACY_HMAC_MODE=accept` | `APP_INSTALLATION_MODE=shadow` o `enforce` + fila `AppBuild` en Prisma con `status = ACTIVE`. |
| **Prueba enviada en `POST attest`** | `HMAC_SHA256(key, "${nonce}.${packageId}.${certSha256}")` | Llave EC P-256 generada en Keystore (`publicKeySpki`, `jkt`) + firma `KM-CERO-ENROLL/1` + bootstrap `KM-CERO-BOOTSTRAP/1` con HMAC versionado por `kid`. |
| **Prueba por cada petición** | Solo `x-dp` JWT + mismo `User-Agent`. | `x-dp` (`t=4`) **+** 4 cabeceras PoP firmadas con la clave privada del Keystore (`KM-CERO-POP/1`). |
| **Protección contra clonación** | Baja: si extraen el secreto HMAC de una APK, pueden falsificar peticiones desde cualquier bot. | Alta: aunque extraigan el secreto bootstrap para nuevas inscripciones (mitigable con Key Attestation / rotación de `kid`), **no pueden robar la llave privada EC P-256 del dispositivo legítimo** ni reutilizar `x-dp` robados de la red. |
| **Requisito en Expo** | Posible en JS puro. | **Requiere módulo nativo (`expo-modules-api`) + Development Build**, imposible en Expo Go. |

##### Especificación exacta de firmas para `app-key` (`lib/attestation/pop-canonical.ts` y `enrollment.ts`)

1. **Cálculo de `jkt`:**  
   `jkt = base64url_no_padding(SHA256(spkiDerBytes))` (exactamente 43 caracteres).
2. **String canónico de registro (`KM-CERO-ENROLL/1`):**  
   7 líneas unidas por `\n` (sin `\n` final):
   ```text
   KM-CERO-ENROLL/1
   <nonce>
   <packageId>
   <certSha256_lowercase_64hex>
   <versionCode_entero>
   <channel>
   <jkt>
   ```
   Se firma con `ECDSA` + `SHA-256` en formato **DER (ASN.1)** y se codifica en `base64url` sin padding → campo `registrationSignature`.
3. **String canónico de bootstrap (`KM-CERO-BOOTSTRAP/1`):**  
   `enrollHash = base64url(SHA256(utf8(enrollmentCanonical)))`  
   4 líneas unidas por `\n`:
   ```text
   KM-CERO-BOOTSTRAP/1
   <kid>
   <enrollHash>
   <registrationSignature>
   ```
   `bootstrap.mac = base64url(HMAC_SHA256(bootstrapSecretDelKid, utf8(bootstrapCanonical)))`.
4. **String canónico PoP por petición (`KM-CERO-POP/1`):**  
   9 líneas unidas por `\n`:
   ```text
   KM-CERO-POP/1
   <METHOD_UPPERCASE>
   <APP_POP_ORIGIN>          # ej. https://www.kmcero.cu
   <PATH_Y_QUERY_ORDENADA>   # ej. /api/client/x123?purpose=login (parámetros ordenados RFC 3986)
   <CONTENT_TYPE_LOWERCASE>  # ej. application/json (vacío en GET si no se envía)
   <BODY_SHA256_B64URL>      # base64url(SHA256(bytes_crudos_body)); para GET = SHA256("")
   <TS_EPOCH_SECONDS>        # entero, tolerancia ±90 s (APP_POP_CLOCK_SKEW_SEC)
   <NONCE_20_80_CHARS>       # único por request, [A-Za-z0-9_-]{20,80}
   <DP_SHA256_B64URL>        # base64url(SHA256(utf8(x-dp)))
   ```
   Se firma con la clave privada EC P-256 del Keystore → header `x-dp-proof` (DER en `base64url`).

#### Capa 5: Rate limiting, Play Integrity / App Attest, Pinning y Realidad de Seguridad
- **Play Integrity & Apple App Attest:** En `lib/attestation/play-integrity.ts`, la verificación de Google Play Integrity es actualmente un **stub** (`play_integrity_not_implemented`), pensado así porque en Cuba los usuarios descargan la APK por **Apklis o descarga directa** y frecuentemente carecen de Google Play Services confiables. `Apple App Attest` tampoco existe aún en el backend. Por eso en producción el servidor usa `APP_KEY_ATTESTATION_POLICY=optional` (o `off`).
- **Rate Limiting multinivel:** Nginx limita por IP (`api: 60 r/s`, `graphql: 8 r/s`, `graphql_auth: 25 r/s`, `login: 30 r/m`) y Next.js/Redis limita por `ip`, `fpHash`, `(userId, ip)` y presupuesto horario de `x-cs` (`HUMAN_PASS_BUDGET_MAX=20`).
- **Certificate Pinning (TLS Pinning):** El cliente debe validar el hash **SHA-256 del SPKI** del certificado TLS de `kmcero.cu` **siempre con al menos 1 pin de respaldo (backup pin)** en la capa nativa (OkHttp `CertificatePinner` en Android / `TrustKit` o `URLSessionDelegate` en iOS) para impedir ataques MITM mediante proxies locales (mitmproxy, Charles, Burp) usados por clonadores para capturar `meta`, `x-cs` y queries GraphQL.
- **Ofuscación:** En Android activar **Hermes bytecode**, **R8 / ProGuard** (`enableMinifyInReleaseBuilds = true`, `enableShrinkResourcesInReleaseBuilds = true`) y strip de símbolos nativos. En JS usar nombres neutros y no exponer lógica de llaves maestras.

> **Principio irrenunciable (qué es realista y qué NO):**  
> **El cliente nunca es 100 % confiable.** Cualquier cadena enviada dentro del binario JS/Java/Kotlin (incluyendo `OPAQUE_ALIAS_TRANSPORT_KEY`, `OFFICIAL_APP_UA` y cualquier `OFFICIAL_APP_HMAC_KEY` de bootstrap) **puede ser extraída** mediante ingeniería inversa de un dispositivo con root o Frida.  
> - **Lo realista:** elevar el costo del ataque combinando TLS pinning + PoP con llave hardware no exportable (impide clonar una sesión activa o hacer replay desde granjas sin un dispositivo físico por cuenta) + cuotas por usuario/CI/dirección en el servidor + reconciliación estricta de stock e inventario únicamente en servidor.  
> - **Lo NO realista:** creer que ofuscar JS en React Native o guardar una API key estática en `.env` (`EXPO_PUBLIC_*`) volverá imposible que un atacante inspeccione o emule llamadas HTTP. La seguridad real vive **en el backend** (validación de cuotas, email verificado, FUC, `humanPass` con captcha, `purchase-intent`, `AppInstallation` revocable y anti-poison).
