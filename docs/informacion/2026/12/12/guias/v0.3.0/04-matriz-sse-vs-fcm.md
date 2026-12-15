# Matriz SSE vs Expo Push / FCM

[Índice v0.3.0](README.md) · Gap: [v0.2.0/01-notificaciones-background.md](../v0.2.0/01-notificaciones-background.md) · Gateway: [v0.1.0/10-push-gateway.md](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md)

---

## Rol de cada canal

| Canal | Quién inicia | Cuándo sirve | Persistencia bandeja |
| --- | --- | --- | --- |
| **SSE** (`cupet-push-gateway`) | La APK (XHR largo + JWT) | App en **foreground** (y a veces background breve si el proceso vive) | Evento también en Postgres `Notification` + ZSET Redis |
| **Expo Push → FCM/APNs** | El servidor (tras `dispatchNotification`) | App en **background** o **killed** | Misma fila Postgres; el push es solo “despertador” + banner |
| **GraphQL inbox** | La APK al abrir campana | Siempre (histórico / unread) | Fuente de verdad UI bandeja |

**Regla de producto:** SSE **sigue** siendo el canal en vivo para inbox/invalidaciones en foreground. FCM/Expo **no** reemplaza el gateway; lo complementa cuando no hay proceso JS.

---

## Matriz por estado de la app

| Estado app | SSE | Push remoto | Bandeja GraphQL al abrir |
| --- | --- | --- | --- |
| Foreground | Activo → banner local + invalidate + ack | Puede llegar también; cliente evita doble UX agresiva | Actualizada vía invalidate |
| Background (proceso vivo) | A menudo suspendido / cortado | Preferido para heads-up | Al volver: refetch |
| Killed / force-stop | Muerto | **Único** camino a banner SO | Al abrir: `myNotifications` + SSE `since` |
| Sin GMS / sin ruta a Google | Activo en foreground | Puede fallar | Igual que hoy |
| Sin red datos | Ninguno | Ninguno | Caché local si hubiera; si no, vacío hasta red |

---

## Duplicados y ack

| Tema | Comportamiento deseado |
| --- | --- |
| Mismo `id` por SSE y por push | UI: un banner en foreground (SSE gana); ack SSE cuando aplica (`topic !== 'stock'`) |
| Usuario solo ve push y abre días después | Inbox GraphQL tiene la fila; SSE backlog TTL ~24 h puede haber expirado |
| Broadcast `LOW_STOCK` | Solo SSE/broadcast Redis en v1 — **no** Expo masivo |

---

## Diagrama mental

```text
[Hecho de negocio]
        │
        ▼
 dispatchNotification (Next)
        │
        ├─► Postgres Notification          ──► GraphQL inbox
        ├─► Redis Pub/Sub + ZSET           ──► Gateway SSE ──► APK foreground
        └─► Expo Push API (PROPUESTA v0.3) ──► FCM/APNs    ──► APK background/killed
```

---

## Qué no mezclar

- No meter sockets SSE dentro de Firebase.
- No apagar el gateway “porque ya hay FCM” (Cuba / sin GMS / ETECSA: SSE sigue siendo el diseño base).
- No usar push remoto como única fuente de verdad de la bandeja.
