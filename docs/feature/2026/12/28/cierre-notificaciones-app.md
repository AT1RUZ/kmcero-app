# Cierre de los 4 problemas de notificaciones en la app

Fecha: 2026-12-28
Repo: `kmcero-app` (app), con cambios coordinados en `tienda-virutal`

## Alcance

Correcciones sobre lo planificado el 2026-12-24:

1. **Limpiar notificaciones del teléfono al entrar**
   - `dismissPresentedNotifications()` se sigue llamando al montar y al pasar
     `AppState` a `active`.
   - También se limpia la bandeja del sistema y el badge al tocar una notificación
     (`attachPushHandlers`), antes de encolar la ruta.
   - El backlog SSE reenviado por el gateway al reconectar con `?since=` llega
     marcado con `replay: true`; la app actualiza cursor, invalida consultas y
     manda ACK, pero no vuelve a publicar avisos viejos en la bandeja del sistema.

2. **Una sola notificación de stock por producto**
   - El backend ya reemplaza el aviso vigente y envía `tag` (ver commit
     `5a9c7e0` en `dev-zurita`).
   - En `sseClient.ts` el identificador local se resuelve con
     `resolveNotificationIdentifier`: prioriza `tag`; si falta, reconoce
     `STOCK_AVAILABLE` por `type` o por nombre de evento (`stock.available`,
     mayúsculas/espacios incluidos) y usa `stock-<productId>`; valida que
     `productId` sea texto no vacío.
   - `evt.data` se acepta como objeto o JSON serializado.

3. **No reabrir el producto al cerrar y volver a tienda**
   - `ShopScreen` avisa al padre con `onProductIdConsumed` en cuanto consume
     `params.productId`.
   - `BuyerTabShell` limpia el `productId` de su estado local y navega a `shop`
     sin parámetros; App hace lo mismo para la tienda anónima.
   - Un nuevo toque sobre otra notificación (aunque sea el mismo producto) crea
     un nuevo objeto de parámetros y vuelve a abrir el modal una sola vez.

4. **Icono de la app en notificaciones agrupadas**
   - Se define `NOTIFICATION_THREAD_IDENTIFIER = 'kmcero'`.
   - Las notificaciones locales del SSE lo pasan como `threadIdentifier` en
     `content`; con grupo explícito, `expo-notifications` crea el resumen
     agrupado con el icono monocromo del hijo.
   - Los payloads remotos de `tienda-virutal` incluyen
     `data.threadIdentifier = 'kmcero'` (FCM y Expo Push).

## Verificación

- `pnpm typecheck`
- `pnpm test -- --ci`
- `pnpm check:secrets`
- `npx expo export --platform android`
- Tests backend tocados (`fcm-push.test.ts`, `expo-push-client.test.ts`) y
  typecheck de `tienda-virutal`.
- Prueba en dispositivo Android pendiente (requiere publicación).

## Despliegue

- **Requiere redeploy del backend** (`tienda-virutal`, rama `dev-zurita`):
  incluye `5a9c7e0` y los cambios del 2026-12-28 (tag de stock, `threadIdentifier`
  y marca `replay` del backlog SSE). Sin migración de BD.
- **La app requiere OTA** (o build si se publica una versión nueva) para tomar
  los cambios JS. No se cambió `app.json` (sigue `1.2.0`), `eas.json` ni `.env`.
- Publicar OTA con la cuenta propietaria del proyecto; la cuenta actual no tiene
  permisos sobre el proyecto EAS.
