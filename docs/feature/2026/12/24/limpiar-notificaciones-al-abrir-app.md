# Limpiar las notificaciones del teléfono al entrar a la app

Fecha: 2026-12-24
Repo: `kmcero-app`

## Problema

Al abrir la APK quedaban en la barra/centro de notificaciones avisos viejos que ya
no aportaban nada (stock, pedidos, actualizaciones).

## Plan

1. Añadir un helper `dismissPresentedNotifications()` en el módulo de push de la
   app que, de forma fail-safe:
   - llame a `Notifications.dismissAllNotificationsAsync()` (limpia las
     notificaciones presentadas por KM Cero);
   - ponga el badge a cero con `Notifications.setBadgeCountAsync(0)` cuando esté
     disponible;
   - ignore web, módulo nativo ausente o errores.
2. Llamarlo desde `App.tsx`:
   - al montar la app (entrada en frío);
   - cuando `AppState` pasa a `active` (volver a la app desde segundo plano).
3. No tocar la bandeja in-app (`Notification` en BD) ni cancelar notificaciones
   programadas: solo se retiran las ya presentadas en el sistema operativo. No se
   limpia ante cada notificación recibida en foreground.

## Verificación

- Con avisos en la barra de estado, abrir/volver a KM Cero deja la barra limpia.
- El badge queda en 0.
- La bandeja de la campana conserva los avisos.
- `pnpm typecheck`, `pnpm test -- --ci` y export Android.

## Despliegue

Solo OTA de la app. No requiere cambios de backend.
