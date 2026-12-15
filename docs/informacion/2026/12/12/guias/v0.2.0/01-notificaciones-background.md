# Notificaciones en background / app cerrada — gap y plan

[Índice v0.2.0](../../../11/guias/v0.2.0/README.md) · [Push gateway SSE (v0.1.0)](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md) · Propuesta servidor: `tienda-virutal/docs/informacion/2026/12/06/app-oficial-expo/05-entornos-red-y-cambios-backend.md` §7.5

> **Plan de implementación activo:** [v0.3.0](../v0.3.0/README.md) (FCM / Expo Push). Este doc queda como **diagnóstico** del gap SSE-only.

---

## Causa (por qué solo llegan en primer plano)

El canal oficial en producción es **SSE** (`cupet-push-gateway`):

1. La APK abre `GET /api/notifications/stream` (XHR + JWT) mientras hay sesión.
2. Al llegar un evento Redis, el cliente muestra una **notificación local** con `expo-notifications`.
3. Cuando la app pasa a **segundo plano** o el proceso se **mata**, Android/iOS suspenden o destruyen el JS y el socket HTTP. El stream **deja de existir**.
4. El servidor **no** puede “buscar” al teléfono: no hay FCM / Expo Push / APNs en `services/push-gateway` ni en Next (verificado: sin `DevicePushToken`, sin `POST /api/notifications/push-token`, sin envío a `exp.host` ni Firebase Admin).

Por eso el comportamiento reportado es esperado con la arquitectura actual: **solo foreground** (o memoria reciente mientras el XHR sobrevive un instante).

Otras apps “despiertan” el dispositivo con **push remoto del SO** (FCM/APNs). Eso es exactamente lo que falta en el backend.

---

## Qué hace la app hoy (cliente)

| Capacidad | Estado |
| --- | --- |
| SSE + ack + `?since=` + backlog al reabrir | Implementado |
| Banner local en foreground (`scheduleNotificationAsync`) | Implementado |
| Permisos + canal Android `kmcero-alerts` (HIGH) | Implementado |
| Reconnect SSE al volver a `AppState === active` | Implementado (recupera backlog; no es push en killed) |
| Tap → pedidos / producto / inbox | Implementado |
| `POST/DELETE /api/notifications/push-token` (Expo Push) | Cliente fail-soft detrás de `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` (PROPUESTA §7.5; 404 no rompe) |
| Foreground Service permanente para SSE 24/7 | **No** (coste batería + notificación fija; ver alternativas abajo) |

---

## Gap en servidor (obligatorio para “como otras apps”)

Implementar la **PROPUESTA §7.5** en `tienda-virutal` (no inventar otros paths):

1. Modelo Prisma `DevicePushToken` (`userId`, `installationId`, `provider: EXPO|FCM|APNS`, `pushToken`, `platform`, `active`, …).
2. `POST /api/notifications/push-token` (Bearer + PoP) y `DELETE` en logout.
3. Tras `dispatchNotification` (personal), job asíncrono a **Expo Push API** (`https://exp.host/--/api/v2/push/send`) y/o FCM Admin para tipos de alto impacto (`PAYMENT_RECEIVED`, `ORDER_UPDATED`, `SHIPPING_UPDATE`, …).
4. Payload con `title` / `body` / `data` (`orderId`, `orderNumber`, `link`) compatible con el parser de la APK (`resolveNotificationDataToRoute`).

**Nota Cuba / GMS:** FCM puede fallar en dispositivos sin Google Play Services. Por eso el diseño histórico eligió SSE. El push remoto sigue siendo el único camino fiable para **app killed**; SSE + foreground service es un complemento opcional, no un sustituto completo.

Cuando el endpoint exista, en la APK basta con `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` (EAS / `.env`) — el cliente ya registra el Expo Push Token en fail-soft.

---

## Alternativa solo-SSE (segundo plano, no killed)

Mantener el stream vivo con un **Foreground Service** Android (notificación fija “KM CERO conectado”) según `docs/informes/2026-09/08/notificaciones-push-sin-firebase.md`. Requiere módulo nativo / Notifee y no cubre iOS ni force-stop. **No implementado** en esta versión: el gap prioritario es §7.5.

---

## Cómo probar

### A. Foreground (debe funcionar ya)

1. Login buyer → stream activo.
2. Disparar evento (pedido / script Redis `PUBLISH user:<id>:notifications …`).
3. Banner local + badge inbox.

### B. Background breve → volver a abrir (backlog SSE)

1. App en background unos segundos/minutos.
2. Generar notificación en servidor.
3. Volver a la app: el cliente reabre SSE con `?since=` y debe mostrar locales del backlog no acked (si el ZSET Redis aún las tiene, TTL ~24 h).

### C. App cerrada / killed (espera fallo hasta §7.5)

1. Forzar cierre de KM CERO.
2. Generar notificación.
3. **No** debe llegar banner del SO (no hay push remoto).
4. Al abrir de nuevo: bandeja GraphQL + backlog SSE vía `since` / inbox.

### D. Cliente push preparado (sin servidor)

1. `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` en build.
2. Login → la app obtiene Expo Push Token y hace POST; si 404, sigue OK (fail-soft).
3. Cuando ops despliegue §7.5, el mismo build (o uno con el flag) empieza a registrar de verdad.

---

## Archivos app relevantes

- `src/lib/notifications/sseClient.ts` — stream + locales + resume AppState  
- `src/lib/notifications/pushRegistration.ts` — permisos, canales, token Expo (flag)  
- `src/lib/notifications/notificationRoute.ts` — tap → pantalla  
- `src/api/endpoints.ts` — paths PROPUESTA `notificationsPushToken*`  
