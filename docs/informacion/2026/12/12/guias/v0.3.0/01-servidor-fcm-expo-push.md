# Servidor — FCM / Expo Push (PROPUESTA §7.5)

[Índice v0.3.0](README.md) · [Plan](../../../../../../feature/2026/12/12/guias/v0.3.0/00-plan-implementacion.md) · Origen: `tienda-virutal/docs/informacion/2026/12/06/app-oficial-expo/05-entornos-red-y-cambios-backend.md` §7.5 · Dispatch vivo: `lib/notifications/dispatch.ts`

Leyenda: **EXISTENTE** = código en repo · **PROPUESTA** = a implementar · **NO EXISTE** = citado en docs pero ausente en disco.

---

## Resumen de arquitectura

| Capa | Rol hoy | Rol tras v0.3.0 |
| --- | --- | --- |
| Next.js (`dispatchNotification`) | Postgres + Redis Pub/Sub + ZSET | **+** lectura tokens activos + POST a Expo Push API (async) |
| `cupet-push-gateway` | SSE `/stream`, `/ack`, `/health` | **Sin cambio de producto** (sigue SSE) |
| Nginx `location /api/notifications/` | Todo → gateway :8080 | **PROPUESTA:** exceptuar `push-token` → Next |
| Prisma | `Notification` + enum tipos | **+** `DevicePushToken` |

**Decisión recomendada (vs texto §7.5):** el registro de tokens y el envío remoto viven en **Next** (tiene Prisma, JWT buyer, PoP). El gateway permanece liviano (solo sockets). §7.5 menciona `services/push-gateway` como hogar conceptual del “push”; en la práctica meter Prisma/Firebase en el gateway contradice su diseño (ver `services/push-gateway/README.md`).

`lib/notifications/push-events.ts` (**NO EXISTE**): enganchar el envío en `dispatch.ts` o extraer helper `sendExpoPushForUser(userId, payload)` llamado desde ahí.

---

## S1 — Schema Prisma {#s1}

### EXISTENTE

```prisma
// prisma/schema.prisma — ya existe
model Notification { ... }
enum NotificationType {
  ORDER_CREATED
  ORDER_UPDATED
  PAYMENT_RECEIVED
  SHIPPING_UPDATE
  NEW_MESSAGE
  PRODUCT_REVIEW
  LOW_STOCK
  PROMOTION
  SYSTEM
  CART_EXPIRATION
  SECURITY_ALERT
}
```

No hay `DevicePushToken` (grep schema: solo `Notification`).

### PROPUESTA (alineada a §7.5)

```prisma
enum DevicePushProvider {
  EXPO
  FCM
  APNS
}

model DevicePushToken {
  id             String             @id @default(cuid())
  userId         String
  installationId String?
  provider       DevicePushProvider
  pushToken      String
  platform       String             // "android" | "ios" | ...
  active         Boolean            @default(true)
  createdAt      DateTime           @default(now())
  updatedAt      DateTime           @updatedAt
  user           User               @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([pushToken])
  @@index([userId, active])
  @@index([userId, installationId])
}
```

Notas:

- Cliente APK hoy envía `provider: 'EXPO'` (token `ExponentPushToken[...]`). Expo entrega a FCM/APNs; no hace falta registrar FCM nativo en v1.
- `installationId` opcional en v1 si el body aún no lo manda; preferible upsert por `pushToken` + actualizar `userId`/`installationId`.
- Añadir relación inversa en `model User` según convención del schema.

---

## S2 — POST / DELETE push-token {#s2}

### Contrato (PROPUESTA; paths ya tipados en la APK)

| | |
| --- | --- |
| Path | `/api/notifications/push-token` |
| Métodos | `POST` registro/upsert · `DELETE` desactivar al logout |
| Auth | Bearer JWT buyer (`userId`) |
| App oficial | `x-dp` + PoP (`enforceAppPop`) — la app llama con `withAuth: true`, `withDevicePass: true` |

#### POST body (lo que envía hoy la APK)

```json
{
  "pushToken": "ExponentPushToken[…]",
  "provider": "EXPO",
  "platform": "android"
}
```

**PROPUESTA extensión (P5 app):** incluir `installationId` desde SecureStore si está disponible, para multi-dispositivo limpio.

#### POST respuesta sugerida

```json
{ "ok": true, "id": "<cuid>", "provider": "EXPO", "active": true }
```

#### DELETE

- Auth igual.
- Body opcional `{ "pushToken": "…" }` o desactivar todos los tokens activos del `userId` (+ `installationId` si viene).
- Logout APK hoy: DELETE sin body (`unregisterPushTokenOnBackend`) → servidor debe desactivar **todos** los del usuario o los de la instalación actual si se puede inferir de PoP/`x-dp`.

#### Errores

| Código | Caso |
| --- | --- |
| 401 | Sin JWT / JWT inválido |
| 403 | PoP / device-pass fallido (política app) |
| 400 | `pushToken` vacío o `provider` inválido |
| 405 | Método no soportado |

### Archivo sugerido

- **Crear:** `tienda-virutal/app/api/notifications/push-token/route.ts`

Patrón de auth a copiar (EXISTENTE): `app/api/client/sync/route.ts` — JWT → `enforceAppPop` → lógica.

### Nginx (crítico) {#nginx}

**EXISTENTE:** `location /api/notifications/` → `cupet-push-gateway:8080` (docs `docs/informes/2026-09/14/nginx-push-gateway-produccion.md`).

**PROPUESTA:** ruta exacta a Next **antes** del location genérico:

```nginx
# Antes del location /api/notifications/ que apunta al gateway
location = /api/notifications/push-token {
    # proxy_pass hacia el upstream Next (mismo patrón que /api/graphql)
    # ...
}
```

Sin esto, POST/DELETE nunca llegan a Prisma.

**Alternativa descartada en v1:** implementar registro dentro de `server.mjs` del gateway (sin Prisma hoy = habría que añadir DB o HTTP interno a Next).

---

## S3 — Despacho tras `dispatchNotification` {#s3}

### EXISTENTE (`dispatch.ts`)

1. Persiste `Notification` (si `persistToDb !== false`).
2. `PUBLISH user:<userId>:notifications`.
3. `ZADD notif:user:<userId>` (TTL 24 h, máx 50).
4. Return `PushEventPayload`.

Broadcast (`dispatchBroadcastNotification`) → canal `broadcast:<topic>` — **no** enviar Expo Push masivo en v1 (ruido + coste).

### PROPUESTA

Tras el pipeline Redis (o en `finally` no bloqueante):

```ts
// Pseudocódigo — no pegar secretos
void sendRemotePushForUser(input.userId, payload).catch((err) => {
  console.warn('[notif-dispatch] expo push failed', err)
})
```

#### Tipos de alto impacto (v1)

Incluir al menos (coinciden con enum + uso real en transfermóvil/orders):

- `PAYMENT_RECEIVED`
- `ORDER_UPDATED`
- `ORDER_CREATED`
- `SHIPPING_UPDATE`
- `CART_EXPIRATION`
- `SECURITY_ALERT`
- `NEW_MESSAGE`

Excluir en v1 (o flag): `LOW_STOCK` / `PROMOTION` vía broadcast; `PRODUCT_REVIEW` según producto.

#### Expo Push API

- URL: `https://exp.host/--/api/v2/push/send`
- Mensaje mínimo:

```json
{
  "to": "ExponentPushToken[…]",
  "title": "<payload.title>",
  "body": "<payload.message>",
  "sound": "default",
  "channelId": "kmcero-alerts",
  "data": {
    "id": "<notifId>",
    "type": "<type>",
    "orderId": "...",
    "orderNumber": "...",
    "link": "..."
  }
}
```

`data` debe ser compatible con `resolveNotificationDataToRoute` en la APK (`orderId` / `orderNumber` / `link`).

#### Tokens

- Query: `DevicePushToken` where `userId` + `active` + `provider = EXPO` (v1).
- Si Expo ticket/receipt `DeviceNotRegistered` → `active = false`.

#### Feature flag servidor

`ENABLE_EXPO_PUSH_DISPATCH=true` — si false/ absent, solo SSE (rollback ops sin redeploy de schema).

---

## S4 — Secrets y env {#s4}

| Variable | Dónde | Notas |
| --- | --- | --- |
| `ENABLE_EXPO_PUSH_DISPATCH` | Next / stores | Rollback |
| `EXPO_ACCESS_TOKEN` | Next (recomendado en prod) | Header `Authorization: Bearer` hacia Expo; **nunca** en repo ni `EXPO_PUBLIC_*` |
| `JWT_SECRET` | Next + gateway | **EXISTENTE** — mismo secreto; no mezclar con Expo |
| Credenciales Firebase Admin | Solo si se implementa provider `FCM` nativo (v2) | Fuera de v1 si Expo basta |

App (EAS / `.env` cliente) — ver [02](../../../../../../feature/2026/12/12/guias/v0.3.0/02-apk-cliente-fcm.md):

| Variable | Rol |
| --- | --- |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | Habilita POST/DELETE desde APK |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | Fallback `projectId` para `getExpoPushTokenAsync` |

---

## Seguridad JWT / PoP

| Control | Detalle |
| --- | --- |
| JWT buyer | Claim `userId`; mismo que GraphQL/SSE |
| PoP + `x-dp` | Evita que un cliente no oficial registre tokens a escala |
| No confiar en `userId` del body | Siempre del JWT |
| Rate-limit | Reutilizar límites de rutas autenticadas app; opcional bucket por `userId` en push-token |
| Gateway | Sigue verificando solo JWT en stream; **no** necesita conocer Expo |

---

## Gateway vs Next — checklist decisión

| Responsabilidad | Next | Gateway |
| --- | --- | --- |
| CRUD `DevicePushToken` | Sí | No |
| Llamada `exp.host` | Sí | No (v1) |
| SSE stream / ack / ping | No | Sí |
| Nginx carve-out `push-token` | Upstream Next | — |

---

## Prueba smoke servidor

1. Migración aplicada.
2. `POST /api/notifications/push-token` con JWT+PoP de buyer de prueba → 200 + fila `active`.
3. `dispatchNotification` tipo `PAYMENT_RECEIVED` → log/ticket Expo OK (o dry-run con flag).
4. `DELETE` → `active=false`.
5. `GET /api/notifications/stream` sigue OK (regresión SSE).
