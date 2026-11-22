# 2. Inventario real de APIs (REST, SSE y GraphQL)

Este inventario está verificado directamente contra `app/api/**`, `lib/graphql/schema/typeDefs.ts`, `lib/graphql/schema/resolvers/*` y `services/push-gateway/server.mjs`.

**Base URL de producción:** `https://www.kmcero.cu` (alias `https://kmcero.cu`).

---

## 2.1 Reglas generales de transporte y cabeceras

| Cabecera | Cuándo enviarla | Regla crítica del backend |
| --- | --- | --- |
| `User-Agent` | **Siempre** | Debe ser **exactamente el mismo string** en `attest` y en toda la sesión. Debe parecer navegador (`Mozilla/5.0 ... Chrome/120.0.0.0 ...`) **y** contener el token `OFFICIAL_APP_UA` (ej. `OFFICIAL_APP_UA_KMCERO/1.0`). **Prohibido** enviar `okhttp` o `Dart` (Middleware responde `403` vacío). |
| `Sec-Fetch-Dest`, `Sec-Fetch-Mode`, `Sec-Fetch-Site`, `sec-ch-ua`, `sec-ch-ua-mobile`, `sec-ch-ua-platform`, `Accept-Language` | **Siempre** en REST `/api/*` y GraphQL | Requeridos si el `User-Agent` declara Chrome ≥ 90; si faltan, `evaluatePassiveHeaders()` marca `no-sec-fetch` / `chrome-no-sec-ch-ua` y el catálogo puede caer en **poison operativo** (`OUT`). |
| `Authorization` | Toda operación privada (y catálogo con `PUBLIC_SHOP_ENABLED` apagado) | Formato `Bearer <JWT>`. |
| `x-dp` | Catálogo, captcha, mutaciones, `/api/client/*` | JWT del *device-pass* devuelto por `attest`. |
| `x-cs` | `sync`, `purchase-intent`, `pay`, `x3c8d` (`addToCart`), `x3c8e` (`createOrder`) | JWT *human-pass* devuelto en login/registro o `/api/human-pass/renew`. Además es la **clave de cifrado `w0.`** del cuerpo y respuesta. |
| `x-dp-ts`, `x-dp-nonce`, `x-dp-content-sha256`, `x-dp-proof` | Solo si `x-dp` es `t=4` (`app-key`) y `APP_INSTALLATION_MODE` activo | Firma ECDSA P-256 sobre canonical `KM-CERO-POP/1`. |

> **Nota sobre rutas con `OPAQUE_ALIAS_ROTATE=on`:**  
> En producción con rotación activa, las rutas canónicas `/api/client/attest`, `/api/client/sync`, `/api/client/pay`, `/api/client/purchase-intent`, `/api/human-pass/renew`, `/api/captcha` y `/api/auth/login-risk-probe` responden **`404` con cuerpo vacío**. Deben consumirse a través de `/api/client/<paths[po[i]]>` leído de `/api/client/meta`.  
> Las únicas rutas del bloque que permanecen accesibles en su ruta canónica son `GET /api/client/meta` y `POST /api/graphql` (aunque GraphQL también puede ir por `paths[po[9]]`).

---

## 2.2 Endpoints REST — Bootstrap, Atestación y Step-Up (`/api/client/*`, `/api/captcha`, `/api/human-pass/*`)

### `GET /api/client/meta` **[EXISTENTE]**
- **Auth:** Pública (Rate limit: `120 req/min` por IP → `429` vacío).
- **Response `200 OK`:**
```json
{
  "p": "w0.BASE64URL..."
}
```
- **Contenido descifrado con `OPAQUE_ALIAS_TRANSPORT_KEY` (`a7Kq2Z0pR9mT4wX1nJ6bV3sD`):**
```json
{
  "v": "80123",
  "exp": 1795142400000,
  "ops": ["x9a1b2c3d4", "x0e1f2a3b4", "x5c6d7e8f9", "x1a2b3c4d5"],
  "paths": ["x7k...", "x2m...", "..."],
  "po": [3, 7, 1, 0, 9, 2, 5, 4, 8, 6],
  "keys": ["x...", "x...", "..."],
  "sk": ["x...", "..."],
  "wk": "hex...",
  "wv": "80123"
}
```
- **Mapeo lógico (`CLIENT_PATH_KINDS` en `lib/fingerprint/attest-alias-ids.ts`):**
  - `po[0]`: `attestGet` · `po[1]`: `attestPost` · `po[2]`: `sync` · `po[3]`: `pay` · `po[4]`: `purchaseIntent` · `po[5]`: `humanPassRenew` · `po[6]`: `captcha` · `po[7]`: `loginRiskProbe` · `po[8]`: `meta` · `po[9]`: `graphql`.
- **Mapeo lógico `keys[]` (`ATTEST_KEY_KINDS`):**
  - `0: signals`, `1: app`, `2: webProof`, `3: nonce`, `4: dp`, `5: deviceHint`, `6: type`, `7: payload`, `8: mac`, `9: packageId`, `10: certSha256`, `11: bucket`.

---

### `GET /api/client/{paths[po[0]]}` (Attest Challenge) **[EXISTENTE]**
- **Auth:** Pública (Rate limit: `30 req/min` por IP → `429` vacío).
- **Response `200 OK` cuando `APP_INSTALLATION_MODE=off` (modo legacy):**
  *(Las claves `nonce` pueden venir renombradas por `meta.keys[3]`)*
```json
{
  "<keys.nonce>": "base64url-24bytes",
  "purpose": "legacy-app-hmac",
  "expiresIn": 120
}
```
- **Response `200 OK` cuando `APP_INSTALLATION_MODE=shadow|enforce`:**
```json
{
  "<keys.nonce>": "base64url-32bytes",
  "purpose": "installation-enrollment",
  "expiresIn": 300,
  "algorithms": ["ES256"],
  "hmacKids": ["apk-2026-08", "apk-2026-07"],
  "attestationPolicy": "optional"
}
```
- **Errores:** `404` (rotación activa y llamada al path canónico, o `FINGERPRINT_MODE=off`), `429` (rate limit), `503` (Redis no disponible en modo enrollment).

---

### `POST /api/client/{paths[po[1]]}` (Attest Register / Device-Pass) **[EXISTENTE]**
- **Auth:** Pública (Rate limit: `20 req/min` por IP; máx. `16 KB` de body).
- **Opción A — Legacy / Transición (`app-hmac`):**
```json
{
  "<keys.app>": {
    "<keys.type>": "app-hmac",
    "<keys.payload>": {
      "<keys.nonce>": "<nonce>",
      "<keys.packageId>": "cu.cupet.isp.kmcerocliente",
      "<keys.certSha256>": "<64-hex-lowercase>",
      "<keys.mac>": "hmac_sha256_hex(`${nonce}.${packageId}.${certSha256}`)"
    }
  }
}
```
- **Response `200 OK` (HMAC):** `{ "<keys.dp>": "<JWT t=3, c=2>" }`.
- **Opción B — Instalación Keystore (`app-key`, recomendado con `APP_INSTALLATION_MODE=shadow|enforce`):**
```json
{
  "<keys.app>": {
    "<keys.type>": "app-key",
    "<keys.payload>": {
      "mode": "register",
      "<keys.nonce>": "<nonce>",
      "<keys.packageId>": "cu.cupet.isp.kmcerocliente",
      "<keys.certSha256>": "<64-hex-lowercase>",
      "versionCode": 10200,
      "versionName": "1.2.0",
      "channel": "direct",
      "publicKeySpki": "<SPKI DER base64url>",
      "jkt": "<SHA256(spkiDer) base64url (43 chars)>",
      "registrationSignature": "<ECDSA-SHA256 DER base64url de KM-CERO-ENROLL/1>",
      "bootstrap": {
        "kid": "apk-2026-08",
        "mac": "<HMAC_SHA256 base64url de KM-CERO-BOOTSTRAP/1>"
      }
    }
  }
}
```
- **Response `200 OK` (`app-key`):**
```json
{
  "<keys.dp>": "<JWT t=4, c=2>",
  "installationId": "uuid",
  "keyId": "cuid",
  "buildId": "cuid",
  "jkt": "43-chars-base64url",
  "assurance": "HMAC_BOOTSTRAP"
}
```
- **Errores:** `400` cuerpo vacío (keys canónicas con rotación ON, `AppBuild` no `ACTIVE`, firma o HMAC inválido, nonce usado), `413` cuerpo > 16 KB, `429` rate limit.

---

### `POST /api/client/installations/rotate` **[EXISTENTE]**
- **Auth:** `x-dp` (`t=4`) + PoP válido (`enforceAppPop`).
- **Request:** `{ "publicKeySpki": "<b64url>", "jkt": "<43 chars>", "newKeySignature": "<firma ECDSA sobre KM-CERO-ROTATE/1\\n${installationId}\\n${keyId}\\n${jkt}>" }`.
- **Response `200 OK`:** `{ "dp": "<nuevo JWT t=4>", "keyId": "...", "jkt": "..." }`.
- **Errores:** `400` campos/firma inválidos, `403` cuerpo vacío (PoP inválido o `dp` no `t=4`).

---

### `GET /api/client/{paths[po[6]]}?purpose=login` (Captcha SVG) **[EXISTENTE]**
- **Auth:** Pública para `purpose=login`; en cualquier otro `purpose` exige `x-dp` confiable si `FINGERPRINT_MODE=enforce`. Con `dp t=4` también pasa por PoP. Rate limit: `10 req/min` IP y `15 req/min` `fpHash`.
- **Response `200 OK`:**
```json
{
  "captchaId": "opaque-signed-id",
  "svg": "<svg xmlns=\"http://www.w3.org/2000/svg\" ...>...</svg>"
}
```
  *(Solo si `NODE_ENV !== 'production'` y `CAPTCHA_DEV_EXPOSE_ANSWER=1` incluye `"devAnswer"`).*
- **Errores:** `403` cuerpo vacío (`captcha_dp_denied`), `404` rotación, `429` vacío, `503` vacío.

---

### `POST /api/client/{paths[po[5]]}` (Renovar `x-cs`) **[EXISTENTE]**
- **Auth:** `Authorization: Bearer <JWT>` (rol `BUYER` activo) + PoP (si `t=4`) + `x-dp` recomendado. Rate limit: `8 req/min` por `(userId, ip)`.
- **Request:**
```json
{
  "svgCaptchaId": "<captchaId>",
  "svgCaptchaAnswer": "AB12"
}
```
- **Response `200 OK`:** `{ "humanPass": "<nuevo JWT x-cs>" }`. Además resetea el budget `HUMAN_PASS_BUDGET` del usuario.
- **Errores:** `400` `{ "error": "...", "ref": "E_..." }` (captcha incorrecto o caducado), `401`/`403`/`429` vacíos.

---

### `POST /api/client/{paths[po[4]]}` (Purchase Intent `pi`) **[EXISTENTE]**
- **Auth:** `Authorization: Bearer <JWT>` + `x-cs` + `x-dp` + PoP (si `t=4`). Rate limit: `20 req/min` por `(userId, ip)`.
- **Request:** `{ "p": "w0..." }` cifrado con `x-cs` cuyo JSON en claro es `{ "productId": "cm...", "quantity": 1 }`.
- **Response `200 OK`:** `{ "p": "w0..." }` descifrado con `x-cs` → `{ "needed": true, "pi": "<JWT t=7>", "expiresInSec": 180 }` (si `PURCHASE_INTENT_MODE=off`, `needed: false, pi: null`).
- **Errores:** `400`/`401`/`403`/`429` cuerpo vacío (o `403` si se agotó el budget de `x-cs`).

---

### `GET /api/client/{paths[po[2]]}` (Sync ALTCHA PoW) **[EXISTENTE]**
- **Auth:** `Authorization: Bearer <JWT>` + `x-cs` + `x-dp` + PoP (si `t=4`). Rate limit: `60 req/min` IP.
- **Response `200 OK`:** `{ "p": "w0..." }`. Al descifrar con `x-cs` devuelve el challenge ALTCHA:
```json
{
  "algorithm": "PBKDF2/SHA-256",
  "challenge": "<hex>",
  "maxnumber": 180,
  "salt": "<salt?expires=...>",
  "signature": "<hmac-hex>"
}
```
*(Nota: `altcha-lib` puede devolver formato plano `{ algorithm, challenge, salt, signature, maxnumber }` o `{ parameters, signature }` según versión; el cliente debe soportar ambos como hace `scripts/official-app-add-to-cart.test.ts` en `asChallenge()`).*
- **Errores:** `403` `{ "error": "...", "code": "CLIENT_OUT_OF_SYNC", "ref": "E_..." }` si `x-dp` falla en `enforce`; `404` cuerpo vacío si falta `x-cs` o JWT.

---

### `POST /api/client/{paths[po[3]]}` (Checkout Transfermóvil + QR) **[EXISTENTE]**
- **Auth:** `Authorization: Bearer <JWT>` (comprador con `emailVerified: true`) + `x-cs` + `x-dp` + PoP (si `t=4`).
- **Request:** `{ "p": "w0..." }` cifrado con `x-cs`. JSON en claro:
```json
{
  "phone": "5351234567",
  "cx": "w0...",
  "metadata": {
    "shippingAddressId": "cm_addr_id",
    "itemDeliveryMethods": "[{\"productId\":\"cm_prod_id\",\"deliveryMethod\":\"PICKUP\",\"branchId\":\"cm_branch_id\"}]"
  },
  "resumeOrderNumber": null
}
```
  *Regla crítica:* `itemDeliveryMethods` debe serializarse como **string JSON** dentro de `metadata`.
- **Response `200 OK`:** `{ "p": "w0..." }` descifrado con `x-cs`:
```json
{
  "success": true,
  "orderId": "cm_order_id",
  "orderNumber": "KM-20261119-XXXX",
  "externalId": "KM-20261119-XXXX",
  "amount": 25.5,
  "qrCode": "{\"id_transaccion\":\"...\",\"importe\":25.5,\"moneda\":\"USD\",\"numero_proveedor\":6801092,\"version\":\"\"}",
  "redirectUrl": "/checkout/transfermovil/pay?orderNumber=KM-20261119-XXXX",
  "resumed": false
}
```
- **Errores:**
  - `400` cifrado con `x-cs`: `{ "error": "mensaje de negocio..." }`.
  - `403` JSON en claro `{ "error": "...", "code": "CLIENT_OUT_OF_SYNC", "ref": "E_..." }` si falla `cx` / `x-cs` / `x-dp`.
  - `403` cuerpo vacío si el motor de riesgo (`TM_PAY_RISK`) niega el QR o falla PoP.
  - `503` cifrado con `x-cs`: `{ "error": "...", "orderNumber": "...", "orderId": "...", "needsTmRegister": true, "payAttempts": 3 }` (el pedido local quedó creado; reintentar usando `resumeOrderNumber` con un **`cx` nuevo**).

---

### `POST /api/client/{paths[po[7]]}` (Login Risk Probe) **[EXISTENTE]**
- **Propósito:** Llamado por la web si un usuario intenta login sin `x-dp` válido; siempre responde `200 { "ok": true }` (decoy). La app oficial **no necesita llamarlo** porque siempre atesta primero y envía `x-dp`.

---

## 2.3 Endpoints REST — Autenticación, Estado de Cuenta y Utilidades

| Método & Ruta | Auth | Request / Query | Response `200` | Errores principales |
| --- | --- | --- | --- | --- |
| `POST /api/auth/session` **[EXISTENTE]** | Ninguna (JWT en body) | `{ "token": "<jwt>" }` | `{ "ok": true }` + `Set-Cookie: token` (HttpOnly) | `400`, `401` (Solo útil si usas Expo Web con cookies; móvil nativo no la necesita). |
| `DELETE /api/auth/session` **[EXISTENTE]** | Opcional `Bearer` | — | `{ "ok": true }` (marca `noteLogout` para evitar penalización de cadencia en móvil compartido). **Recomendado llamarlo al cerrar sesión en la app.** | — |
| `POST /api/auth/google` **[EXISTENTE]** | `x-dp` + PoP (si `t=4`) | `{ "credential": "<id_token>" }` o `{ "access_token": "..." }`, opcional `mode: "login" \| "register"` | `{ "token": "<jwt>", "humanPass": "<x-cs>", "user": { ... } }` | `400` (`DISPOSABLE_EMAIL`, `EMAIL_PLUS_ALIAS`), `401` token Google inválido, `403` (`ACCOUNT_BANNED`, `REGISTRATION_DISABLED`, `CLIENT_OUT_OF_SYNC`), `404` (`NOT_REGISTERED` si `mode=login`). |
| `POST /api/auth/forgot-password` **[EXISTENTE]** | Pública (Rate limit 5/h email e IP) | `{ "email", "svgCaptchaId", "svgCaptchaAnswer", "mobile": true }` | `{ "ok": true, "message": "Si el correo está registrado..." }` | `400` captcha incorrecto (`captchaHint: "wrong" \| "regenerate"`), `503` error SMTP. |
| `POST /api/auth/reset-password` **[EXISTENTE]** | Pública (Rate limit 20/h IP) | `{ "token": "<email-token>", "newPassword": "..." }` | `{ "ok": true }` (incrementa `authVersion` e invalida sesiones previas). | `400` política de contraseña (≥8 chars, 1 letra, 1 número) o token caducado, `429`. |
| `GET /api/auth/ban-status` **[EXISTENTE]** | Opcional `Bearer` | — | `{ "ok": true, "banned": boolean, "reason"?, "permanent"?, "expiresAt"?, "contact": { ... } }` | — |
| `GET /api/auth/access-block-status` **[EXISTENTE]** | Pública (cookie web) | — | `{ "blocked": boolean, "notice": ..., "contact": { "telegramUrl", "siteName" } }` | — |
| `GET /api/auth/registration-status` **[EXISTENTE]** | Pública | — | `{ "ok": true, "registrationEnabled": boolean }` | — |
| `GET /api/verify-email?token=...` **[EXISTENTE]** | Pública | Query `token` | Redirect `302` a `/verificar-email?token=...` (en móvil usar la mutación GraphQL `verifyEmail(token)` al interceptar el deep link). | — |

---

## 2.4 Endpoints REST — Pagos, Imágenes, Anuncios, FUC, Despachador y Salud

| Método & Ruta | Auth | Request / Query | Response `200` | Errores / Notas |
| --- | --- | --- | --- | --- |
| `GET /api/transfermovil/status?externalId=<orderNumber>` **[EXISTENTE]** | `Bearer` (dueño del pedido) | Query `externalId` | `{ "externalId", "local": { "orderId", "orderNumber", "paymentStatus", "orderStatus", "paidAt", "total", "expired", "externalPickup" } }` | `400`, `401`, `404`. **Solo lectura de BD** (polling recomendado cada 3–5 s tras abrir TM). |
| `GET /api/transfermovil/pay-session?orderNumber=<orderNumber>` **[EXISTENTE]** | `Bearer` (dueño) | Query `orderNumber` | `{ "orderId", "orderNumber", "externalId", "amount", "qrCode", "paymentPayload", "paymentStatus", "orderStatus", "expiresAt", "paid", "expired" }` | Útil para reanudar un pedido `PENDING` desde "Mis pedidos". Reintenta `payOrder` si faltaba registro en TM. |
| `GET /api/transfermovil/open-app?orderNumber=<orderNumber>` **[EXISTENTE]** | `Bearer` (dueño) | Query `orderNumber` | Redirect `302` a `intent://send/#Intent;action=android.intent.action.SEND;type=text/plain;...` | `401`, `404`, `410` (plazo vencido). En React Native es mejor construir la acción nativa directamente con `paymentPayload` de `pay-session` o `client/pay`. |
| `POST /api/checkout/laberinto` **[EXISTENTE]** | `Bearer` (`emailVerified`) | `{ "metadata": { "shippingAddressId", "itemDeliveryMethods" } }` | `{ "pendingId", "paymentUrl", "code", "orderId" }` | `400`, `401`, `403`, `502`, `503`. Abre `paymentUrl` en WebBrowser / Custom Tab. |
| `GET /api/payments/laberinto/status/[pendingId]` **[EXISTENTE]** | `Bearer` | Path `pendingId` | Estado del pago Laberinto | Consultar al retornar desde `paymentUrl`. |
| `POST /api/payments/laberinto/cancel/[pendingId]` **[EXISTENTE]** | `Bearer` | Path `pendingId` | Cancela pending no pagado | — |
| `POST /api/checkout` **[EXISTENTE]** | `Bearer` (`emailVerified`) | `{ "paymentMethod", "metadata": { "shippingAddressId", "itemDeliveryMethods" } }` | `{ "sessionId", "url" }` (Stripe Checkout) | En Cuba suele estar inactivo/restringido. |
| `POST /api/upload-image` **[EXISTENTE]** | `Bearer` (sin rol restriction para `avatar`; `SELLER`/`ADMIN` para `product`) | `multipart/form-data`: `file` (JPG/PNG/WEBP ≤ 10 MB), `context` (`product` \| `avatar`), `subjectUserId` (opcional admin) | `{ "url": "https://www.kmcero.cu/api/media/...", "key": "..." }` | `400`, `401`, `403`, `429` (60/min IP). Genera variantes `.thumb.webp` y `.md.webp`. |
| `POST /api/delete-image` **[EXISTENTE]** | `Bearer` (dueño o `ADMIN`) | `{ "url": "https://www.kmcero.cu/api/media/..." }` | `{ "ok": true }` | `400`, `401`, `403`. |
| `GET /api/media/[...path]` **[EXISTENTE]** | Pública | Ej. `/api/media/products/abc.jpg` o `.thumb.webp` | Binario imagen con `Cache-Control: public, max-age=86400` | `404`. Proxy hacia MinIO interno (genera `.thumb.webp`/`.md.webp` on-demand). |
| `GET /api/announcements/active` **[EXISTENTE]** | Opcional `Bearer` | — | `{ "ok": true, "items": [{ "id", "kind", "title", "body", "priority", ... }] }` | Lista avisos/alertas que el usuario aún no ha marcado con `ack`. |
| `POST /api/announcements/ack` **[EXISTENTE]** | Opcional `Bearer` | `{ "id": "<announcementId>" }` | `{ "ok": true }` | `400`, `404`. |
| `POST /api/fuc/lookup` **[EXISTENTE]** | `Bearer` | `{ "carnetIdentidad": "11 dígitos" }` | `{ "carnetIdentidad", "fullName", "primerNombre", ..., "fromCache" }` | `400` (`invalid_ci`), `401`, `404` (`not_found`), `422` (`disabled`), `424` error externo, `429` (`rate_limited` con `Retry-After`). |
| `POST /api/dispatcher/offline-fulfill` **[EXISTENTE]** | `Bearer` (`DISPATCHER`/`SELLER`/`ADMIN`/`COMERCIAL`) | `{ "orderId", "occurredAt": "<ISO>", "pickupPin"?, "markPaid"?, "markDelivered"? }` | `{ "ok": true, ..., "paidAt", "deliveredAt" }` | `400`, `401`, `403`, `404`, `409` (cancelado/reembolsado), `429` (60/min). Endpoint clave para la APK de despachador. |
| `GET /api/buyer-assistant/status` **[EXISTENTE]** | Pública | — | `{ "available": boolean }` | — |
| `POST /api/buyer-assistant/chat` **[EXISTENTE]** | Pública (cuota por IP/deviceId) | `{ "messages": UIMessage[], "locale": "es"\|"en", "pathname"?, "deviceId"? }` | Stream de texto Vercel AI SDK (`toUIMessageStreamResponse`) | `400`, `429`, `503` (`ASSISTANT_SUSPENDED`). |
| `POST /api/log-client-error` **[EXISTENTE]** | Pública (30/min IP) | `{ "message": "..." }` | `{ "ok": true }` | `429`. |
| `GET /api/health/live` **[EXISTENTE]** | Pública | — | `200 OK` | Liveness probe para monitoreo. |
| `GET /api/health` **[EXISTENTE]** | `Bearer` (`ADMIN`) | — | `{ "ok": true, "checks": { database, smtp, minio, transfermovil, ... } }` | `401`, `403`. |

---

## 2.5 Canal en tiempo real (SSE — `cupet-push-gateway`)

Servido por `services/push-gateway/server.mjs` detrás de Nginx (`location /api/notifications/`).

| Método & Ruta | Auth | Parámetros | Comportamiento |
| --- | --- | --- | --- |
| `GET /api/notifications/health` **[EXISTENTE]** | Pública | — | `{ "status": "ok", "activeConnections": n, "activeUsers": n, "uptimeSeconds": n, "memory": {...} }` |
| `GET /api/notifications/stream` **[EXISTENTE]** | `Bearer <JWT>` o `?token=<JWT>` | Query `?since=<epoch_ms>` o header `Last-Event-ID` | Devuelve `text/event-stream`. Envía `: connected`, luego `: ping` cada 30 s. Entrega eventos personales (`PAYMENT_RECEIVED`, `ORDER_UPDATED`, etc.) y broadcasts de stock (`event: LOW_STOCK`, `topic: "stock"`). Reentrega eventos personales no confirmados si se envía `?since=`. |
| `POST /api/notifications/ack` **[EXISTENTE]** | `Bearer <JWT>` o `?token=<JWT>` | `{ "id": "<eventId>" }` (o `notificationId`) | `200 { "ok": true, "acknowledged": true, "id": "..." }`. Evita que el evento personal vuelva a entregarse al reconectar con `?since=`. |

---

## 2.6 Inventario GraphQL (`POST /api/graphql` o `/api/client/{paths[po[9]]}`)

Todas las peticiones GraphQL comparten:
- **Método:** `POST`
- **Headers:** `Content-Type: application/json`, `User-Agent` oficial + headers de navegador, `x-dp`, `Authorization: Bearer <JWT>` (si aplica) y firmas PoP si `x-dp` es `t=4`.
- **Nota importante:** En producción `introspection` y Apollo Landing Page están desactivados (`NODE_ENV === 'production'`).

### A. Mutaciones opacas (obligatorio resolver nombre vía `meta.ops[]` y cifrar con `w0.`)

| Índice `meta.ops` | Nombre canónico | Clave de cifrado `w0.` | Payload en claro (request) | Respuesta descifrada |
| --- | --- | --- | --- | --- |
| **`ops[0]`** | `x9f2a` (**Login**) | `svgCaptchaId` (o `m:<email>` en dev) | `{ email, password, svgCaptchaId, svgCaptchaAnswer, mobile: true }` *(opcional `kmDevLogin` solo despachador dev)* | `{ token, humanPass, user }` |
| **`ops[1]`** | `x9f2b` (**Registro**) | `svgCaptchaId` (o `m:<email>` en dev) | `{ email, password, name, role: "BUYER"\|"SELLER", svgCaptchaId, svgCaptchaAnswer, mobile: true }` | `{ token, humanPass, user }` |
| **`ops[2]`** | `x3c8d` (**Add to Cart**) | **`x-cs`** (`humanPass`) | `{ productId, quantity, cx, pi? }` (`quantity` número; `cx` de `sync`; `pi` de `purchase-intent`) | `{ cart, job, quantityCapped, stockAvailabilityTier }` |
| **`ops[3]`** | `x3c8e` (**Create Order** — efectivo/presencial/genérico; para TM usar `POST /api/client/pay`) | **`x-cs`** (`humanPass`) | `{ shippingAddressId, paymentMethod, itemDeliveryMethods: [{ productId, deliveryMethod, branchId? }], transactionId?, cx }` | Objeto `Order` completo |

### B. Queries de catálogo y vitrina (nombres canónicos)

| Operación | Auth | Variables principales | Qué devuelve y reglas móviles |
| --- | --- | --- | --- |
| `shopPageBootstrap` | `Bearer` (salvo `PUBLIC_SHOP_ENABLED=true`) | `category, categories, search, sellerId, brands, ratings, featuredLimit` | `{ categories[], featuredProducts[], productPriceBounds { min, max } }`. |
| `products` | `Bearer` (salvo `PUBLIC_SHOP_ENABLED=true`) | `categories, minPrice, maxPrice, search, sortBy, sellerId, limit (≤48), offset (≤10000), brands, ratings` | `PaginatedProducts` (`products[]`, `total`, `page`, `totalPages`, `hasNextPage`). Usar **`stockAvailabilityTier`** (`AVAILABLE` \| `LOW` \| `OUT`) e `isInStock` (en comprador `inventory` llega siempre `0`). |
| `product(id: ID!)` | `Bearer` (salvo público) | `id` | Detalle completo (`description`, `deliveryOptions`, `paymentPriceRules`, `dailyMinQuantityPerUser`, `dailyMaxQuantityPerUser`, `highDemandReservationQueue`, `seller`, `reviews`). Sin `x-dp` confiable los datos sensibles del seller llegan redactados y el exceso >20 consultas/10 min al mismo SKU dispara poison `OUT`. |
| `productPickupBranches(productId: ID!)` | Pública / `Bearer` | `productId` | Sedes activas con `PICKUP` disponible y cupo restante hoy (`id, name, address, schedule, acceptsPayAtPickup, acceptsEfectivo, acceptsZelle, acceptsTransfermovilPayment, acceptsLaberintoPayment`). |
| `userProductDailyUsage(productId: ID!)` | `Bearer` (`BUYER`) | `productId` | `{ orderedToday, inCart, total, dailyMinQuantityPerUser, dailyMaxQuantityPerUser, remaining }`. |
| `categories(all: Boolean)` | Pública | `all` | Árbol de categorías y `productCount`. |
| `unitOfMeasures` | Pública | — | Unidades de medida activas (`code`, `symbol`, `measureKind`). |

### C. Queries y Mutaciones de usuario, direcciones, carrito, pedidos y notificaciones

| Operación | Tipo | Auth / Requisitos | Descripción breve |
| --- | --- | --- | --- |
| `me` | Query | `Bearer` | Perfil del usuario autenticado (`id, email, name, role, emailVerified, isOAuthOnly, isActive, ...`). |
| `updateProfile(name, avatar)` | Mutation | `Bearer` | Actualiza nombre y URL de avatar (subido antes con `/api/upload-image`). |
| `changePassword(currentPassword, newPassword)` | Mutation | `Bearer` | Valida política (`≥8`, letra + número) e incrementa `authVersion`. |
| `verifyEmail(token)` / `resendVerificationEmail` / `verificationEmailStatus` | Mut / Mut / Query | `verifyEmail`: Pública o `Bearer`; resto `Bearer` | Verificación de correo electrónico. |
| `logout` | Mutation | Opcional `Bearer` | Devuelve `true` (complementar con `DELETE /api/auth/session` y borrado local). |
| `myCart` / `myCartShop` / `myCartItemCount` | Query | `Bearer` (`BUYER`, `emailVerified`) | Carrito actual; `myCartShop` es la versión ligera recomendada para el badge/drawer. |
| `cartReservationJob(id: ID!)` | Query | `Bearer` (`BUYER`, `emailVerified`) | Poll de cola cuando `x3c8d` o `updateCartItem` devuelve `job != null` (`QUEUED`, `PROCESSING`, `COMPLETED`, `FAILED`). |
| `updateCartItem(input: { cartItemId, quantity })` | Mutation | `Bearer` + `emailVerified` + `x-dp` | Actualiza cantidad (puede encolar `job`). |
| `removeFromCart(cartItemId: ID!)` / `clearCart` | Mutation | `Bearer` + `emailVerified` + `x-dp` | Libera reservas de stock inmediatamente. |
| `myAddresses` / `address(id)` | Query | `Bearer` + `emailVerified` | Direcciones/destinatarios guardados. |
| `createAddress` / `updateAddress` / `deleteAddress` / `setDefaultAddress` | Mutation | `Bearer` + `emailVerified` + `x-dp` | Exige `identityDocumentType: ID_CARD`, carnet cubano de 11 dígitos válido y (si `FUC_ENABLED=true`) coincidencia de nombre contra el directorio FUC. |
| `myOrders(status, limit, offset)` / `order(id)` / `orderByNumber(orderNumber)` | Query | `Bearer` + `emailVerified` (comprador) o dueño/staff | Lista de pedidos raíz (`rootOrderId: null`) con `subOrders`, `items`, `pickupPin` (visible para comprador/seller/despachador de sucursal). |
| `cancelOrder(id, reason)` | Mutation | `Bearer` (`BUYER`, `emailVerified`, `x-dp`) | Cancela pedido si aún es elegible. |
| `pollTransfermovilOrderStatus(orderId)` / `recoverTransfermovilCancelledPaidOrder(orderId)` / `fulfillTransfermovilAwaitingStockReservation(orderId)` | Mutation | `Bearer` | Herramientas de conciliación/recuperación de pago TM desde detalle de pedido. |
| `requestOrderRefund(orderId, reason)` / `orderRefundEligibility(orderId)` | Mut / Query | `Bearer` | Solicitud de devolución TM dentro de las 24 h si el producto tiene `allowsRefund: true`. |
| `myNotifications(unreadOnly, limit, offset)` / `unreadNotificationsCount` / `markNotificationAsRead` / `markAllNotificationsAsRead` / `deleteNotification` | Query / Mut | `Bearer` | Bandeja persistente en Postgres (notificaciones **personales**; los broadcasts de stock **no** aparecen aquí). |
| `myWishlist` / `addToWishlist` / `removeFromWishlist` / `clearWishlist` | Query / Mut | `Bearer` | Lista de deseos. |
| `productReviews(productId, limit, offset)` / `canReviewProduct(productId)` / `createReview` / `updateReview` / `deleteReview` | Query / Mut | `productReviews`: pública; resto `Bearer` | Reseñas de productos. |
| `myConversations` / `messages(userId, limit, offset)` / `unreadMessagesCount` / `sendMessage` / `markMessageAsRead` / `deleteMessage` | Query / Mut | `Bearer` | Mensajería comprador ↔ tienda. |
| `pickupOrders` / `markOrderFulfilled(orderId, pickupPin)` | Query / Mut | `Bearer` (`DISPATCHER`/`SELLER`/`ADMIN`) | Flujo principal de la app despachador (`kmcerodespachador`). |

---

## 2.7 Códigos de error GraphQL y HTTP que debe manejar la app

| Código / HTTP | Origen | Significado real | Acción recomendada en Expo |
| --- | --- | --- | --- |
| `UNAUTHENTICATED` / HTTP `401` | GraphQL `context.ts` o REST | JWT faltante, expirado (>24 h), `authVersion` cambiado (reseteó clave) o cuenta desactivada/baneada en caché. | Limpiar JWT de `SecureStore`, verificar `GET /api/auth/ban-status` si aplica, o redirigir a `/login`. |
| `FORBIDDEN` / HTTP `403` | Resolvers / REST | Correo no verificado (`"Debes verificar tu correo electrónico antes de continuar."`), rol incorrecto (ej. `SELLER` intentando usar carrito) o recurso ajeno. | Si el mensaje es de correo sin verificar, navegar a pantalla de verificación + `resendVerificationEmail`. |
| `ACCOUNT_BANNED` | `x9f2a` / `/api/auth/google` | Cuenta suspendida (`extensions: { banReason, permanent, expiresAt }`). | Cerrar sesión y mostrar pantalla de cuenta suspendida con motivo y expiración. |
| `CLIENT_OUT_OF_SYNC` | `opaqueSecurityChallengeError` | Oráculo unificado de step-up/seguridad: `x-cs` faltante/vencido, `cx` inválido o reusado, `pi` ausente/vencido, `x-dp` inválido, o alias canónico enviado con rotación activa. (`ref: E_...` es decoy). | 1) Refrescar `meta`, 2) si venció `x-dp`, re-atestar, 3) si venció `x-cs`, pedir captcha y llamar a `humanPassRenew`, 4) regenerar `pi` y `cx` frescos. |
| `BAD_USER_INPUT` + `extensions.captchaHint` | `x9f2a` / `x9f2b` | `wrong` (texto incorrecto) o `regenerate` (caducado/ya usado). | **Siempre** solicitar un nuevo captcha SVG; el anterior se consume al primer intento. |
| `BAD_USER_INPUT` + `REGISTRATION_DISABLED` | `x9f2b` / `/api/auth/google` | Registro público cerrado temporalmente por admin (`SystemConfig.registrationEnabled=false`). | Mostrar mensaje informativo y deshabilitar alta en UI. |
| HTTP `403` con **cuerpo vacío** | `middleware.ts` / `enforceAppPop` | `User-Agent` bloqueado (`okhttp`/`Dart`), IP baneada por `IP Guard`, o firma PoP (`t=4`) inválida en modo `enforce`. | Si ocurre con PoP `t=4`: verificar reloj del teléfono (`x-dp-ts`), re-atestar `dp` y revisar `APP_POP_ORIGIN`. |
| HTTP `404` con **cuerpo vacío** | `/api/client/[slot]` o rutas canónicas | Slot de alias vencido (`client_slot_unknown`) o rotación activa llamada en ruta canónica. | Invalidar caché de `meta`, hacer `GET /api/client/meta` y reintentar **1 vez**. |
| HTTP `429` (`rate_limit_exceeded` o vacío) | Nginx / Middleware / GraphQL / REST | Límite de frecuencia excedido. Puede incluir `Retry-After` en segundos. | Aplicar *exponential backoff* respetando `Retry-After`; mostrar toast de pausa al usuario. |
| HTTP `503` | Nginx `@maintenance_api` o `client/pay` | Mantenimiento del servidor o fallo transitorio al registrar orden en Transfermóvil (`needsTmRegister: true`). | En `client/pay` con `needsTmRegister: true`, conservar `orderNumber` y reintentar con `resumeOrderNumber` y nuevo `cx`. |
