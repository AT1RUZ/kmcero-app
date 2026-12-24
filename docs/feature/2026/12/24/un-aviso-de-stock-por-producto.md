# Una sola notificación de stock vigente por producto

Fecha: 2026-12-24
Repos: `tienda-virutal` (backend) y `kmcero-app` (local/SSE)

## Problema

Cada aumento de stock creaba un aviso nuevo por suscriptor. Si el vendedor subía
stock dos veces seguidas, el comprador recibía y acumulaba varios avisos del mismo
producto (bandeja y barra del teléfono).

## Plan

Sin cambios de esquema ni migraciones.

### Backend (`tienda-virutal`, rama `dev-zurita`)

1. En `onStockIncreased` (`lib/stock/stock-availability-events.ts`), dentro de la
   misma transacción del inventario y por página de suscriptores:
   - buscar los `Notification` previos de tipo `STOCK_AVAILABLE` de esos usuarios
     cuyo `data.productId` sea el producto que subió;
   - borrar sus filas de `StockNotificationDelivery` (cola pendiente) y las
     notificaciones anteriores;
   - crear el aviso nuevo con el stock acumulado actual y
     `data.tag = "stock-<productId>"`.
   Resultado en bandeja: un solo aviso vigente por producto y suscriptor.
2. En `deliverStockNotifications` (`lib/notifications/stock-subscriptions.ts`),
   añadir `tag` al payload si el aviso es de stock (también para avisos viejos ya
   encolados) para que el envío use el mismo identificador.
3. En los clientes push (`fcm-push.ts` y `expo-push-client.ts`), reenviar `tag`
   (y `url`) en `data`. En FCM, si hay `tag`, usar además
   `android.collapse_key = tag` para que los mensajes pendientes del mismo producto
   se colapsen en el servidor.
4. El cliente Android de Expo toma `data.tag` como identificador de la
   notificación; al compartir el tag entre envíos remotos y locales del mismo
   producto, el nuevo reemplaza al anterior en la barra.

### App (`kmcero-app`)

5. En `sseClient.ts`, al programar una notificación local de stock, pasar
   `identifier = "stock-<productId>"` (o el `tag` recibido) a
   `scheduleNotificationAsync` para que reemplace la anterior del mismo producto.

## Verificación

- Subir stock de un producto dos veces con un comprador suscrito: en bandeja queda
  un solo aviso (el último) y en el teléfono queda una sola notificación de stock
  de ese producto, con la cantidad más reciente.
- Dos productos distintos mantienen una notificación cada uno.
- Otros tipos de notificación no se ven afectados.
- `npx tsx --test` en tests de backend tocados; `pnpm typecheck`,
  `pnpm test -- --ci` y export Android.

## Despliegue

- **Requiere redeploy del backend** (cambia `onStockIncreased` y el envío FCM/Expo).
  Sin migración de BD.
- La APK necesita OTA para el `identifier` local del SSE; el reemplazo de push
  remotos funciona con el backend nuevo aunque la APK sea la actual.
