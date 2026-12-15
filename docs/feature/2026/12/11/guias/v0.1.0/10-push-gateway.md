# Push gateway — guía APK ↔ cupet-push-gateway (C3)

[Índice](../../../../../../informacion/2026/12/11/guias/v0.1.0/README.md) · [Plan P3](00-plan-implementacion.md) · [API REST SSE](../../../../../../informacion/2026/12/11/guias/v0.1.0/02-api-rest.md#sse) · [GraphQL notifs](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#notificaciones) · [Flujos](06-flujos-buyer.md#notificaciones)

Documentación **ejecutable** para conectar la app oficial al microservicio SSE sin abrir el repo web. Fuentes: `tienda-virutal/services/push-gateway/README.md`, `server.mjs`, `lib/notifications/dispatch.ts`, cliente app `src/lib/notifications/sseClient.ts`.

---

## Qué es

`cupet-push-gateway` es un servicio Node HTTP **desacoplado de Next.js** que mantiene conexiones SSE hacia la APK. Multiplexa Redis Pub/Sub (`user:*:notifications`, `broadcast:*:notifications`), reentrega backlog con cursor `since` / `Last-Event-ID`, y manda heartbeats cada ~30 s (anti-CGNAT ETECSA).

---

## Base URL

| Entorno | Cómo resolver |
| --- | --- |
| Producción típica | Mismo origen que la API (`https://www.kmcero.cu`) detrás de Nginx → paths `/api/notifications/*` |
| App | `API_BASE_URL` = `EXPO_PUBLIC_API_BASE_URL` (default `https://www.kmcero.cu`, sin barra final) |
| Gateway local | `http://<host>:8080` (variable servidor `PORT`, default **8080**) |

El cliente actual abre:

```text
GET ${API_BASE_URL}/api/notifications/stream?since=<epoch_ms>
```

No hay `EXPO_PUBLIC_PUSH_GATEWAY_URL` separado en el código actual: el stream usa la misma base API. Si en algún deploy el gateway estuviera en otro host, habría que documentar/añadir env — **hoy no está en `.env.example`**.

---

## Endpoints

### Health

| | |
| --- | --- |
| Métodos path | `GET /health` **o** `GET /api/notifications/health` |
| Auth | Ninguna |
| Respuesta 200 | JSON |

Campos (`server.mjs`):

```json
{
  "status": "ok",
  "activeConnections": 0,
  "activeUsers": 0,
  "uptimeSeconds": 123,
  "memory": {
    "rssMb": 0,
    "heapUsedMb": 0,
    "heapTotalMb": 0,
    "externalMb": 0
  }
}
```

### Stream SSE

| | |
| --- | --- |
| Path | `GET /api/notifications/stream` **o** `GET /stream` |
| Auth | **Obligatoria** — ver [JWT](#jwt) |
| Accept | `text/event-stream` |
| Query | `?token=<jwt>` (alternativa al header), `?since=<epoch_ms>` |
| Header opcional | `Last-Event-ID: <epoch_ms>` |

Respuesta 200 headers relevantes:

- `Content-Type: text/event-stream; charset=utf-8`
- `Cache-Control: no-cache, no-transform`
- `Connection: keep-alive`
- `X-Accel-Buffering: no` (crítico detrás de Nginx)
- `Access-Control-Allow-Origin: *`

Handshake inmediato: comentario SSE `: connected\n\n`.

401:

```json
{ "error": "unauthorized", "code": "UNAUTHORIZED" }
```

405 si no es GET.

### Ack

| | |
| --- | --- |
| Path | `POST /api/notifications/ack` **o** `POST /ack` |
| Auth | Bearer (o `?token=`) |
| Body JSON | `{ "id": "<notifId>" }` **o** `{ "notificationId": "<notifId>" }` |
| Límite body | 8 KB |

200:

```json
{ "ok": true, "acknowledged": true, "id": "<notifId>" }
```

400 si falta id (`missing_notification_id`) o JSON inválido.

El gateway guarda el id en Redis set `notif:ack:<userId>` (TTL **7 días**) y publica en canal `notif:ack` para auditoría.

---

## JWT {#jwt}

Misma sesión buyer que GraphQL/REST:

1. Header preferido: `Authorization: Bearer <jwt>`
2. Alternativa query: `?token=<jwt>` (útil si algún proxy rompe headers; la app usa header vía `buildHeaders`)

Verificación en gateway: `jwt.verify(token, JWT_SECRET)` y claim **`userId` string**. Sin `userId` válido → 401.

**Importante:** `JWT_SECRET` del gateway debe coincidir con el de emisión de tokens buyer del backend. Solo servidor — **nunca** en `EXPO_PUBLIC_*`.

La app reutiliza el JWT de SecureStore (`secureStorage.getJwt()`).

---

## since / Last-Event-ID (reconexión ETECSA)

Tras un corte, el cliente debe reabrir el stream con cursor temporal:

| Fuente | Uso en gateway |
| --- | --- |
| Query `?since=<epoch_ms>` | Preferida si es número finito |
| Header `Last-Event-ID` | Fallback si no hay `since` |

Lógica (`server.mjs`):

1. `minScore = sinceMs + 1`
2. Lee ZSET Redis `notif:user:<userId>` con `ZRANGEBYSCORE minScore +inf LIMIT 0 50`
3. Omite ids presentes en `notif:ack:<userId>`
4. Reenvía eventos SSE pendientes

**Cliente app** (`sseClient.ts`):

- Persiste cursor en SecureStore clave `kmcero.notif.last_since` tras cada evento parseado: preferir `payload.timestamp` (epoch ms del ZSET), luego `createdAt`, luego `Date.now()`.
- En connect: `?since=<saved>` si el valor guardado es numérico (`buildNotificationsStreamUrl` en `sseSince.ts`).
- No envía `Last-Event-ID` hoy (solo query `since`) — suficiente con el contrato del gateway.

Heartbeats: cada `PING_INTERVAL_SEC` (default **30**) el gateway escribe `: ping\n\n`. No son eventos de negocio; el cliente debe ignorar comentarios SSE.

---

## Formato de payload (`PushEventPayload`)

Definido en `lib/notifications/dispatch.ts` (productor Next → Redis → gateway → APK):

```ts
type PushEventPayload = {
  id: string
  userId?: string | null
  topic?: string | null
  type: string
  title: string
  message: string
  data?: unknown
  createdAt: string   // ISO
  timestamp: number   // epoch ms (score ZSET)
}
```

Frame SSE típico (gateway `sendSseEvent`):

```text
id: <event.id>
event: <event.type>
data: <JSON del payload completo o string>

```

(El `data` puede ser el objeto serializado; el cliente parsea JSON.)

### Tipo en app

```ts
type SsePushEvent = {
  id?: string
  type?: string
  title?: string
  message?: string
  topic?: string
  createdAt?: string | number
}
```

Tras parsear: muestra notificación local (`expo-notifications`), invalida queries TanStack (stock / order / cart / notifications), y si hay `id` y `topic !== 'stock'` hace **ack** REST.

---

## Redis (lado servidor — referencia)

| Recurso | Uso |
| --- | --- |
| Pub/Sub `user:<userId>:notifications` | Entrega personal en vivo |
| Pub/Sub `broadcast:<topic>:notifications` | Difusión a todos los sockets |
| ZSET `notif:user:<userId>` | Buffer redelivery (TTL 24 h en dispatch; máx ~50 eventos) |
| Set `notif:ack:<userId>` | Ids confirmados (TTL 7 días en gateway) |
| Pub `notif:ack` | Auditoría ack |

Dispatch personal también persiste en Postgres tabla `Notification` (salvo `persistToDb: false`).

---

## Variables de entorno

### Gateway (servidor)

| Variable | Default / notas |
| --- | --- |
| `PORT` | `8080` |
| `REDIS_DATA_URL` o `REDIS_URL` | Default código `redis://10.16.10.153:6380` |
| `JWT_SECRET` | **Obligatorio** (sin él la validación falla) |
| `PING_INTERVAL_SEC` | `30` |
| `DEBUG` | Logs redelivery / ack |

### App (cliente)

| Variable | Rol |
| --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | Host del stream/ack/health |
| JWT en SecureStore | Auth stream |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | **PROPUESTA** FCM/APNs aparte; default off — el camino oficial en vivo es **SSE**. Background/killed: ver [v0.2.0/01-notificaciones-background.md](../../../../../../informacion/2026/12/12/guias/v0.2.0/01-notificaciones-background.md) |

Headers del stream: mismos `buildHeaders({ jwt })` que el resto de la API (UA oficial, etc.) + `Accept: text/event-stream`.

---

## Cliente app — comportamiento

Archivos:

- `src/lib/notifications/sseClient.ts` — `PushSseClient`, singleton `getPushSseClient` / `stopPushSse`
- `src/lib/notifications/sseSince.ts` — `buildNotificationsStreamUrl` / `resolveSinceCursorMs` / clave SecureStore
- `src/lib/notifications/sseReconnect.ts` — backoff / 401 / Retry-After
- `src/auth/AuthContext.tsx` — arranca/para el stream con la sesión
- UI: `NotificationBell` (ShopHeader) + `NotificationsInboxModal` + `src/api/notifications.ts`

Flujo:

1. Login OK → `getPushSseClient().start()`
2. XHR GET stream con Bearer + `since`
3. `onprogress` parsea chunks SSE
4. Evento → notificación local + invalidate + ack
5. Cierre / error → `decideSseReconnect` (backoff; 401 intenta refresh JWT una vez si flag refresh; si no → logout session)
6. Logout → `stopPushSse()`

Implementación: **XMLHttpRequest** (no `EventSource`) por control de headers en RN.

---

## GraphQL complementario (bandeja / badge)

El SSE no reemplaza la bandeja persistente:

| Op | Uso UI |
| --- | --- |
| `unreadNotificationsCount` | Badge campana (**C2**, estilo `9+`) |
| `myNotifications` | Inbox |
| `markNotificationAsRead` / `markAllNotificationsAsRead` | Leer |
| `deleteNotification` | Borrar |

Ver [03#notificaciones](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#notificaciones).

---

## Checklist de prueba en dispositivo

1. [ ] `GET /api/notifications/health` → `status: ok`
2. [ ] Login buyer en APK → stream abre (sin 401)
3. [ ] Disparar notificación de prueba (pedido / admin / script Redis publish a `user:<id>:notifications`)
4. [ ] Aparece banner/local notification; badge unread sube
5. [ ] Ack no reentrega el mismo id tras reconnect con `since`
6. [ ] Cortar datos ~1 min (simular ETECSA) → reconnect con `since` recupera backlog no acked
7. [ ] Heartbeat no tumba la app; conexión sigue viva > 30 s idle
8. [ ] Tap campana → inbox; mark-read baja badge
9. [ ] Logout corta el stream; otro usuario no recibe eventos ajenos
10. [ ] UA / headers oficiales presentes (no poison por cliente “raro”)

---

## Errores frecuentes

| Síntoma | Causa probable |
| --- | --- |
| 401 stream | JWT ausente/expirado; `JWT_SECRET` gateway ≠ backend |
| Stream cae a los ~30–60 s | Nginx buffer sin `X-Accel-Buffering: no` o proxy buffering on |
| No llegan eventos | Redis Pub/Sub distinto DB; userId claim incorrecto |
| Duplicados tras reconnect | No se llama ack; o `since` no se persiste |
| Solo broadcast stock | Canal `broadcast:*`; ack se omite a propósito si `topic === 'stock'` en app |

---

## Relación con el plan

| Ítem | Doc / punto |
| --- | --- |
| Esta guía = C3 | P3.2 |
| Campana + badge | C2 / P3.1 |
| Inbox | P3.3 |
| Resumen REST | [02#sse](../../../../../../informacion/2026/12/11/guias/v0.1.0/02-api-rest.md#sse) |
