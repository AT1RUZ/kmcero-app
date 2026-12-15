# Bitácora de implementación — 2026-12-15

Objetivo: dejar en verde la suite de Jest, completar el backend de suscripciones de stock, verificar las push notifications y preparar/probar las OTA en dispositivo.

Repos:
- `kmcero-app` (rama `dev_zurita`)
- `tienda-virutal` (rama `dev-zurita`)

Planes de referencia:
- `docs/feature/2026/12/14/planes/2026-12-14-suscripciones-stock-ota-versiones-navbar.md`
- `docs/feature/2026/12/14/planes/2026-12-14-descargas-desde-expo.md`

## Estado al iniciar la sesión

- `pnpm test` en `kmcero-app`: **70 suites / 468 tests en verde** (los errores ESM de `async-storage` y el `ReferenceError` de Expo Winter ya están corregidos en `jest.config.js` / `jest.setup.js`).
- Backend `tienda-virutal` con trabajo en curso sin commitear: endpoints `app/api/app/version` y `app/api/app/download`, `lib/app-release/`, `stock-subscriptions`, `stock-availability-events`, migraciones y docs reorganizados.
- `kmcero-app` con cambios sin commitear: OTA/login, `apkDownload`, `ApkReleasePanel`, mocks de Jest, docs reorganizados.

## Verificación propia al arrancar

- `pnpm test` (kmcero-app): 70 suites, 468 tests, todo en verde. Los warnings de `ExpoUpdates`/`expo-constants` no rompen la suite.
- `src/api/graphql.ts` solo tiene operaciones `subscribeToStockUpdates` / `unsubscribeFromStockUpdates` con variables `userId/stockItemId/priceChangeOnly`; **no coinciden** con el contrato del backend ya añadido (`subscribeToStock(productId)`, `unsubscribeFromStock(productId)`, `myStockSubscriptions`, `Product.isSubscribedToStock`) y no hay UI que las use.
- Confirmado por grep: no existe `TabBarVisibility`/`useHideOnScroll` ni `translateY` en `BottomPill`; el hide-on-scroll de la navbar (fase F) **no está implementado**.
- Confirmado: no existe `scripts/publish-expo-release.mjs` en ninguno de los dos repos.
- `App.tsx` registra push al arrancar y `AuthContext` vuelve a registrar tras login; falta deduplicar.

## Registro de trabajo

- [x] Revisión preliminar de estado y contratos
- [ ] Revisión detallada estado real vs. planes (subagentes en paralelo)
- [ ] Backend de suscripciones de stock: completar y verificar
- [ ] Endpoints de versión/descarga: verificar
- [ ] Push notifications: verificar cliente + backend
- [ ] OTA en dispositivo (requiere VPN y dispositivo físico)
- [ ] Commits pendientes en ambos repos
