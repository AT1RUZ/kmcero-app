# API REST (y SSE) relevante para la app

[Índice](README.md) · [Arquitectura](01-arquitectura-y-stack.md) · [GraphQL](03-graphql.md) · [Seguridad](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md) · [Push gateway](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md)

Catálogo canónico en la app: `src/api/endpoints.ts` (alineado a inventario web `docs/app-oficial-expo/01-inventario-api-rest-graphql.md`).

Base URL: `EXPO_PUBLIC_API_BASE_URL` (default `https://www.kmcero.cu`, sin barra final).

---

## Leyenda

| Campo | Significado |
| --- | --- |
| **auth** | `public` / `bearer` / `bearerOptional` |
| **requires** | Cabeceras extra: `x-dp`, `x-cs`, `pop` (PoP solo si x-dp es `t=4`) |
| **rotation** | Con `OPAQUE_ALIAS_ROTATE=on`, la ruta canónica puede 404; resolver slug desde `meta.paths[po[i]]` vía `resolveClientPath` |
| **encrypted** | Body/respuesta en sobre `w0.` (`{ p }` o envelope) |
| **PROPUESTA** | Catalogada en la app pero **no asumida** en backend; cliente fail-open / gated por flag |

---

## Bootstrap, atestación y step-up {#bootstrap}

### `GET /api/client/meta`

| | |
| --- | --- |
| Auth | public |
| Encrypted | sí (clave `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY` / transport key) |
| App | `metaStore.ts`, `REST_ENDPOINTS.meta` |

Respuesta lógica tras descifrar: `ops[]` (4 mutaciones opacas), `paths[]`, `po[]` (permutación), `keys[]` (alias JSON attest), `sk[]`, `wk`, `wv`, `exp`.

**Siempre** usar meta fresco antes de login/registro/addToCart cuando el servidor rota aliases.

### `GET` / `POST /api/client/attest` (rotación `attestGet` / `attestPost`)

| | |
| --- | --- |
| Auth | public |
| App | `src/api/attest.ts` |

Emite **device pass** JWT (`x-dp`): `t=3` legacy/web o `t=4` instalación app-key. Keys JSON renombrables vía `meta.keys` (`ATTEST_KEY_KINDS` en endpoints.ts).

**Renovación `x-dp` (app):** `ensureFreshDevicePass` → mismo `POST attest` con `app-key` (`mode=register`). Si hay `installationMeta.jkt` y el register responde 400/404 vacío, challenge fresco + `mode=renew`. El servidor debe reemitir `dp` de forma idempotente en `register` (opción A) o aceptar `renew` sin `x-dp` vigente (opción B). Ver [05-seguridad](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md#device-pass-x-dp-y-attest).

### `POST /api/client/installations/rotate`

| | |
| --- | --- |
| Auth | public |
| Requires | `x-dp`, `pop` |

Rotación de instalación / clave pública. **No** sirve para renovar con `x-dp` ya caducado (exige PoP vigente).

### `GET /api/captcha` (rotación `captcha`)

| | |
| --- | --- |
| Auth | public |
| Query | `purpose` (ej. `login`) |
| App | `auth.fetchCaptcha` |

Respuesta típica (campos usados por la app): SVG + `svgCaptchaId` (material de cifrado `k` en login/registro). **Un solo uso**: tras fallo pedir otro.

### `POST /api/human-pass/renew` (rotación `humanPassRenew`)

| | |
| --- | --- |
| Auth | bearer |
| Requires | `x-dp`, `pop` |
| App | renovación de `x-cs` |

TTL human-pass ~1 h. Puede exigir captcha SVG según política servidor. Flag propuesta renovación silenciosa: `EXPO_PUBLIC_ENABLE_SILENT_HUMAN_PASS_RENEW` (requiere backend).

### `GET /api/client/sync` (rotación `sync`)

| | |
| --- | --- |
| Auth | bearer |
| Requires | `x-cs`, `x-dp`, `pop` |
| Encrypted | sí |

Entrega challenge ALTCHA (PoW) para step-up carrito/pago.

### `POST /api/client/purchase-intent` (rotación `purchaseIntent`)

| | |
| --- | --- |
| Auth | bearer |
| Requires | `x-cs`, `x-dp`, `pop` |
| Encrypted | sí |

Ticket JWT `pi` one-shot (~180 s) para `(userId, productId, quantity)` antes de addToCart opaco.

### `POST /api/client/pay` (rotación `pay`)

| | |
| --- | --- |
| Auth | bearer |
| Requires | `x-cs`, `x-dp`, `pop` |
| Encrypted | sí |
| App | `src/api/purchase.ts` |

Checkout/pago vía canal cliente cifrado (Transfermóvil).

### `POST /api/auth/login-risk-probe` (rotación `loginRiskProbe`)

| | |
| --- | --- |
| Auth | public |

Probe de riesgo pre-login (anti-abuso).

---

## Autenticación y cuenta {#auth}

### `POST /api/auth/session`

| | |
| --- | --- |
| Auth | public |
| Body | `{ "token": "<JWT>" }` |
| Comportamiento | Valida JWT y fija cookie HttpOnly (flujo web). App nativa guarda JWT en SecureStore; puede llamar esto para paridad. |
| Código web | `app/api/auth/session/route.ts` |

Respuesta OK: `{ ok: true }`. Errores: 400 token faltante, 401 inválido (o respuesta opaca si Transport V2 enforce).

### `DELETE /api/auth/session`

| | |
| --- | --- |
| Auth | bearerOptional |
| Comportamiento | Limpia cookies; nota logout para no aplicar decay de re-login. **La app debe llamarlo** en logout. |

### `POST /api/auth/google`

| | |
| --- | --- |
| Auth | public |
| Requires | `x-dp`, `pop` |
| Body | `credential` (ID token) y/o `access_token`; `mode` login/register según app |
| App | `auth.ts` + `src/auth/googleOAuth.ts` |
| Flag | `EXPO_PUBLIC_ENABLE_GOOGLE_AUTH` (default **false**) + Client IDs |

### `POST /api/auth/forgot-password` / `POST /api/auth/reset-password`

| | |
| --- | --- |
| Auth | public |
| App | `auth.ts` |

Forgot suele exigir captcha SVG (mismo patrón que login).

### `GET /api/auth/ban-status`

| | |
| --- | --- |
| Auth | bearerOptional |
| App | pantallas ban |

### `GET /api/auth/access-block-status`

| | |
| --- | --- |
| Auth | public |

### `GET /api/auth/registration-status`

| | |
| --- | --- |
| Auth | public |
| Comportamiento | Si registro cerrado (`SystemConfig.registrationEnabled=false`), la UI debe ocultar/bloquear alta. |

### `GET /api/verify-email`

| | |
| --- | --- |
| Auth | public |
| Query | token (deep link) |

También existe mutation GraphQL `verifyEmail` (ver [03](03-graphql.md)).

### `POST /api/auth/refresh` — **PROPUESTA**

| | |
| --- | --- |
| Sección app | `7.2-proposal` |
| Flag | `EXPO_PUBLIC_ENABLE_AUTH_REFRESH` |
| Nota | Solo si hay `refreshToken` en SecureStore. **No asumir** existencia en prod. |

---

## Pagos Transfermóvil y checkout {#pagos}

### `GET /api/transfermovil/status?externalId=`

Auth: bearer. Poll estado pago.

### `GET /api/transfermovil/pay-session?orderNumber=`

Auth: bearer. Sesión para retomar pago.

### `GET /api/transfermovil/open-app?orderNumber=`

Auth: bearer. Deep link / intent hacia app Transfermóvil (`src/api/openTransfermovil.ts`).

### `POST /api/checkout`

Auth: bearer. Checkout genérico (web también usa Laberinto).

### `POST /api/checkout/laberinto` + status/cancel Laberinto

Auth: bearer. Opcional; no es el camino principal de la app compradora TM.

Canal principal app oficial: **`/api/client/pay`** + GraphQL createOrder opaco. Ver [flujos](../../../../../../feature/2026/12/11/guias/v0.1.0/06-flujos-buyer.md#checkout-transfermovil).

---

## Upload y media {#upload-y-media}

### `POST /api/upload-image`

| | |
| --- | --- |
| Auth | bearer |
| App | `src/api/upload.ts` |
| Uso | Avatar, comprobantes |

### `POST /api/delete-image`

Auth: bearer.

### `GET /api/media/:path`

| | |
| --- | --- |
| Auth | public |
| App | `media.ts`, helper `mediaPath()` |
| Uso | Resolver URLs de `Product.images` / avatar (proxy MinIO) |

Ejemplo path: `/api/media/products/abc.jpg`.

---

## Announcements {#announcements}

### `GET /api/announcements/active`

| | |
| --- | --- |
| Auth | bearerOptional |
| Web | `app/api/announcements/active/route.ts` |
| Respuesta | `{ ok: true, items: [...] }` — anuncios activos no acked si hay userId JWT |

### `POST /api/announcements/ack`

| | |
| --- | --- |
| Auth | bearerOptional |
| Body | `{ "id": "<announcementId>" }` |
| Respuesta | `{ ok: true }` |
| Nota | Logueados → BD (`SiteAnnouncementAck`); invitados ack solo cliente |

Kinds Prisma: `NEWS` \| `WARNING` \| `ALERT`. Gate announcements ya en baseline v0.0.1.

---

## Notificaciones SSE {#sse}

Gateway (`cupet-push-gateway`), no Next. **Guía completa:** [10-push-gateway.md](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md) (C3).

| Endpoint | Auth | Notas |
| --- | --- | --- |
| `GET /api/notifications/health` | public | También `/health` |
| `GET /api/notifications/stream` | bearer | Query `token`, `since` / header `Last-Event-ID`. Ping ~30 s. App: `src/lib/notifications/sseClient.ts` |
| `POST /api/notifications/ack` | bearer | Body `{ id }` o `{ notificationId }` |

### `POST` / `DELETE /api/notifications/push-token` — **PROPUESTA**

Flag `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER`. No llamar si false / 404.

Bandeja persistente: GraphQL `myNotifications` / `unreadNotificationsCount` ([03](03-graphql.md#notificaciones)) — badge campana **C2**.

---

## FUC, health, utilidades

| Endpoint | Auth | Notas |
| --- | --- | --- |
| `POST /api/fuc/lookup` | bearer | Identidad / FUC; app `shop` |
| `GET /api/health/live` | public | Liveness |
| `GET /api/health` | bearer | Health autenticado |
| `POST /api/log-client-error` | public | Telemetría cliente |
| `POST /api/dispatcher/offline-fulfill` | bearer | Despachador (fuera buyer core) |
| Buyer assistant status/chat | public | Asistente; no es foco del plan 1–10 |

---

## Versión app — **PROPUESTA** {#version}

### `GET /api/app/version`

| | |
| --- | --- |
| Auth | public |
| App | fail-open si 404 |
| Local | `EXPO_PUBLIC_MIN_VERSION_CODE` hard block opcional |
| UI | `ForceUpdateScreen` |

OTA Expo Updates es independiente (P9 C9): no requiere este endpoint. Force update / APK downloader sí puede usarlo (fail-open).

---

## Rotación: índices `CLIENT_PATH_KINDS`

Orden lógico `po[i]` (de `endpoints.ts`):

| i | Kind |
| --- | --- |
| 0 | attestGet |
| 1 | attestPost |
| 2 | sync |
| 3 | pay |
| 4 | purchaseIntent |
| 5 | humanPassRenew |
| 6 | captcha |
| 7 | loginRiskProbe |
| 8 | meta |
| 9 | graphql |

Ruta real: `/api/client/${meta.paths[meta.po[i]]}` (excepto meta/session canónicos documentados).

---

## Headers comunes (toda petición app)

Definidos en `src/api/config.ts`:

- `User-Agent` con token `EXPO_PUBLIC_OFFICIAL_UA_TOKEN` (default `OFFICIAL_APP_UA_KMCERO`)
- `Accept`, `Accept-Language`, `Sec-Fetch-*`, `sec-ch-ua*`
- `Authorization: Bearer <jwt>` cuando auth
- `x-dp`, `x-cs` según ruta
- PoP: `x-dp-ts`, `x-dp-nonce`, `x-dp-content-sha256`, `x-dp-proof` si t=4

Sin estos, el backend puede marcar el cliente como sospechoso (**poison operativo**: stock OUT falso, delays GraphQL). Ver [05-seguridad.md](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md).

---

## Qué consume ya la app (`src/api`)

| Módulo | Endpoints / uso |
| --- | --- |
| `auth.ts` | captcha, session DELETE, google, forgot/reset, ban/registration/access-block, humanPassRenew, verify email GQL |
| `attest.ts` | meta + attest |
| `shop.ts` | GraphQL catálogo/carrito/direcciones + fuc |
| `orders.ts` | GraphQL myOrders |
| `purchase.ts` / `openTransfermovil.ts` | pay / TM open |
| `upload.ts` / `media.ts` | upload + media URLs |
| `transport.ts` / `httpClient.ts` | resolución paths, cifrado, headers |
| `jobPoll.ts` | poll `cartReservationJob` |

Announcements REST: módulo `src/api/announcements.ts` + gate UI en baseline. SSE: ver [10](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md).
