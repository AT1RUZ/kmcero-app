# Avisos de stock: cada subida, no solo el reingreso

Fecha: 2026-12-16
Repo: `kmcero-app` (textos). El comportamiento vive en `tienda-virutal`.

## Contexto

El backend dejó de avisar solo cuando un producto agotado vuelve a tener stock:
ahora avisa en **cada** aumento, con la cantidad sumada (`Olla Reyna +5`), igual
que el aviso del grupo de Telegram. La suscripción queda activa después de cada
aviso, así que el comprador sigue recibiendo las subidas siguientes.

Ver `tienda-virutal/docs/feature/2026/12/16/avisos-de-stock-por-cada-aumento.md`.

## Cambio en la app

Solo textos del modal de producto (`src/i18n/es.ts`, `src/i18n/en.ts`): la copia
prometía el comportamiento viejo («si se agota y vuelve»).

| Clave | Antes (ES) | Ahora (ES) |
| --- | --- | --- |
| `stock_notify_me` | Avísame de disponibilidad | Avísame cuando suba el stock |
| `stock_notify_active` | Te avisaremos si se agota y vuelve a estar disponible. | Te avisaremos cada vez que suba el stock. |
| `stock_notify_saved` | Aviso guardado. Te avisaremos si se agota y vuelve. | Aviso guardado. Te avisaremos cuando suba el stock. |

En inglés: «Notify me of stock increases», «We'll notify you every time stock
goes up.», «Alert saved. We'll tell you when stock goes up.».

No hay cambios de lógica: el botón sigue llamando a `subscribeToStock` /
`unsubscribeFromStock` y el estado sale de `myStockSubscriptions`. El título y
el mensaje del push los arma el backend.

## Validación

- `pnpm typecheck` → 0 errores.
- `pnpm test -- --ci` → 70 suites / 469 tests en verde.

## Despliegue

El texto nuevo llega por OTA al canal correspondiente. El backend debe desplegarse
antes o a la vez: sin el backend nuevo, el aviso sigue siendo el de reingreso.
