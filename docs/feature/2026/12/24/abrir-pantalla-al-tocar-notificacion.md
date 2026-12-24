# Abrir la pantalla que corresponde al tocar una notificación

Fecha: 2026-12-24
Repo: `kmcero-app` (sin cambios de backend obligatorios)

## Problema

Al tocar un aviso del teléfono no siempre se abría la pantalla esperada:

- Los handlers de tap (`attachPushHandlers`) vivían dentro de `AuthContext` y solo
  se registraban con sesión autenticada; con la app fría o sesión caducada el tap
  se perdía.
- `resolveNotificationDataToRoute` solo reconocía `productId`, `orderId`/`orderNumber`,
  `kind: 'app-update'` y algunos links. No entendía `/productos/<id>` (formato real
  de los avisos de stock) ni tenía respaldo por tipo de notificación.
- Si la app ya estaba en el mismo producto, volver a tocar un aviso de stock de ese
  producto no reabría el modal (el efecto dependía solo del string `productId`).

## Plan

1. Registrar los handlers de respuesta de notificación en la raíz de la app (una
   sola vez), independientes del estado de sesión, y configurar el
   `setNotificationHandler` de foreground al arrancar.
2. Ampliar `resolveNotificationDataToRoute`:
   - actualización (`kind: 'app-update'`, `kind`/`type` de update, link a updates) →
     `cuenta` con `section: 'updates'`;
   - stock (`productId` o link `/productos/:id`, `/producto/:id`, `/product/:id`) →
     `shop` con `productId`;
   - pedidos (`orderId`/`orderNumber` o link de pedidos) → `pedidos`;
   - respaldo por tipo cuando no hay datos de navegación: pedidos
     (`ORDER_CREATED`, `ORDER_UPDATED`, `PAYMENT_RECEIVED`, `SHIPPING_UPDATE`),
     tienda (`STOCK_AVAILABLE`, `LOW_STOCK`, `PROMOTION`, `CART_EXPIRATION`),
     bandeja (`SYSTEM`, `SECURITY_ALERT`, `NEW_MESSAGE`, `PRODUCT_REVIEW`).
   - La bandeja in-app usa el mismo resolver, así que hereda el arreglo.
3. Aceptar `productos` como segmento de deep link en `parseDeepLink`.
4. Hacer que `ShopScreen` reaccione a un nuevo objeto de parámetros (re-tap del
   mismo producto).

## Verificación

- Tocar un aviso de stock (app abierta, en segundo plano o cerrada) abre el
  producto señalado.
- Tocar un aviso de actualización abre `Más → Actualizaciones`.
- Tocar un aviso de pedido/pago/shipping abre Pedidos (con detalle si trae
  `orderId`).
- Tocar un aviso de sistema/seguridad abre la bandeja de notificaciones.
- `pnpm typecheck`, `pnpm test -- --ci` y export Android.

## Despliegue

Solo OTA de la app. No requiere redeploy del backend para este punto.
