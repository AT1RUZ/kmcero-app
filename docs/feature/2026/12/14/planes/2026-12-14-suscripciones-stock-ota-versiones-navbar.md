> Copia de planificación del 14 de diciembre de 2026. Alcance vigente: builds, OTA y distribución de APK en Expo/EAS. La compilación y el alojamiento de APK en servidor propio siguen aparcados. Las ramas de trabajo son `kmcero-app: dev_zurita` y `tienda-virutal: dev-zurita`. Las instrucciones históricas de organización de archivos se sustituyen por la convención de [documentación](../../../../../README.md).

# Plan 1 — Aviso de stock por suscripción, OTA silenciosa y navbar flotante

Fecha: 2026-12-14 (rev. 2)
Repos: `tienda-virutal` (Next + Prisma + gateway SSE) y `kmcero-app` (Expo SDK 58, RN 0.88)
Ramas de trabajo: `tienda-virutal` → `dev-zurita`; `kmcero-app` → `dev_zurita`

**Documentos relacionados**
- `2026-12-14-descargas-desde-expo.md` → **vigente**: publicación de versión, `/api/app/version`, `/api/app/download` (redirección a Expo), descarga in-app con pausa/reanudación y aviso al publicar.
- `2026-12-14-builds-servidor-y-descargas.md` → **aparcado**: build en servidor propio + nginx con 500 KB/s. No implementar.

---

## 0. Diagnóstico

### 0.1 Suscripción a producto + aviso de stock

- **No existe** tabla, mutation ni UI de suscripción a producto.
- Sí existe y funciona: `Notification`, `DevicePushToken`, `FcmSetting`, Redis Pub/Sub, SSE (`services/push-gateway` se suscribe a `user:*:notifications` y `broadcast:*:notifications`) y push FCM HTTP v1 directo.
- Al subir stock hoy:
  - `lib/graphql/schema/resolvers/product.ts` → `updateProductInventory` y `launchHighDemandDrop` llaman `sendStockIncreaseTelegramNotification` (solo al vendedor) y `dispatchBroadcastNotification({ topic:'stock', type:'LOW_STOCK' })`.
  - Ese broadcast **no se persiste**, **no dispara push** y **no filtra por producto**: lo ven solo las apps con SSE abierto.
  - Caminos sin cubrir: `updateProduct` (stock absoluto), `lib/km-cero/sync-reservations-inventory.ts` (sincronización externa), `lib/lottery/*`.
  - `incrementStockAfterOrderCancel` **no debe** avisar (es una devolución, no reposición).
- `Wishlist` existe en el backend, pero la app no la usa.

### 0.2 Actualizaciones

| # | Hallazgo |
| --- | --- |
| 1 | `https://www.kmcero.cu/descargar-app` → **404** (`DEFAULT_UPDATE_URL` en `src/auth/forceUpdate.ts:44`, `src/screens/ForceUpdateScreen.tsx:27`) |
| 2 | `GET /api/app/version` **no implementado** en `tienda-virutal` (solo `[PROPUESTA]` en `docs/app-oficial-expo/05-...`); `fetchAppVersionPolicy()` siempre devuelve `null` |
| 3 | `AppBuild` no guarda URL ni archivo; no hay endpoint público de descarga |
| 4 | `APK_FILE_DOWNLOAD_SUPPORTED = false` en `src/lib/updates/otaUpdates.ts` → nunca hay botón de descarga |
| 5 | `UpdatesPanel` pierde el mensaje real de error de OTA y no distingue “OTA aplicada” de “hay APK nueva” |

> **Corrección de diagnóstico:** `u.expo.dev` (OTA) y el CDN de artefactos de EAS **funcionan sin VPN**
> (confirmado por el dueño). El 403 por IP/país es de `exp.host`, la API de **envío de push**, no de la OTA.
> Queda anulado el riesgo “la OTA de Expo no llega desde Cuba”.

### 0.3 Navbar flotante

- `src/components/navigation/BottomPill.tsx`: pill absoluta, sin estado de visibilidad.
- `BuyerTabShell` la pinta fuera de las pantallas; los scrolls viven en `ShopScreen` (FlatList), `OrdersScreen` (FlatList) y `AccountScreen` (ScrollView).
- No hay `react-native-reanimated` en deps → animación con `Animated` de RN (ya se usa en `ShopScreen`).

---

## 1. Decisiones cerradas (2026-12-14)

1. **Build y OTA**: se quedan **en Expo (EAS)**, que descarga sin VPN.
2. **APK**: publicada desde EAS; el backend guarda la URL, `sha256` y tamaño, y `/api/app/download` **redirige** al artefacto.
3. **Descarga**: **dentro de la app**, con pausa/play, progreso real, reanudación y reintentos; **sin** fallback al navegador.
4. **Publicación**: manual, habilitada solo al cargar **las 6 características** de la versión.
5. **Aviso al publicar**: push a todos los dispositivos activos (idempotente).
6. **Broadcast global de stock**: se **elimina**; se sustituye por suscripciones por producto.
7. **Suscripción de stock**: **solo desde la APK**; la web se rechaza.
8. **Método de trabajo**: este chat **coordina** y reparte en **subagentes en paralelo**.

---

## 2. Fase C — Cliente: flujo de actualizaciones (`kmcero-app`)

> El backend (`/api/app/version`, `/api/app/download`, publicación, aviso) está en `2026-12-14-descargas-desde-expo.md`.

### C1. `src/lib/updates/otaUpdates.ts`

- Propagar el mensaje real de `checkForUpdateAsync` / `fetchUpdateAsync` (hoy se pierde).
- `applyAllPendingOtas()`: bucle `check → fetch` (máx. 2 iteraciones) hasta `up_to_date`; devuelve `{ applied, latestUpdateId }`.
- `getAvailableRelease()`: consulta `/api/app/version` → `{ latestVersionCode, updateUrl, highlights, forceUpdate }`.
- `formatOtaError()`: clasifica `network`, `403`, `disabled`, `no-channel`.

### C2. `UpdatesPanel`

```
[idle] → «Buscar actualizaciones»
  ↓ aplicando OTAs pendientes (% y MB)
  ↓ OTA aplicada → «Reiniciar para aplicar» (o automático, C4)
  ↓ consultando versión del servidor…
     ├─ al día → «Estás al día»
     └─ APK nueva → «1.2.0 disponible» + las 6 características + BOTÓN DESCARGA habilitado
```

- El botón se habilita **solo** si `latestVersionCode > APP_VERSION_CODE` y `updateUrl` válida.
- Estados visibles: `descargando`, `en pausa`, `reintentando n/5`, `verificando`, `instalando`, `error`.
- Comparativa actual→destino con `UpdateVersionCompare` (ya existe).

### C3. Descarga in-app

Ver `2026-12-14-descargas-desde-expo.md` §6 (`apkDownload.ts` + UI + instalador + `REQUEST_INSTALL_PACKAGES`).

### C4. OTA silenciosa en el login

- En `App.tsx` / `src/auth/AuthContext.tsx`, tras `login()` OK y **antes** de entrar al catálogo:
  1. `applyAllPendingOtas()` con timeout de 6 s.
  2. Si descargó: overlay «Actualizando la app…» → `reloadAfterOtaUpdate()` (la sesión persiste en SecureStore).
  3. Si falla o no hay red: continuar sin bloquear.
- Guardas: una vez por sesión (flag en SecureStore con el `updateId`), no en `AppState` resume, no en web.

**Aceptación C:** con OTA publicada y APK nueva publicada, el usuario ve el feedback completo y descarga; en login la OTA se aplica sin intervención.

---

## 3. Fase D — Suscripciones de stock (backend `tienda-virutal`)

### D1. Datos

```prisma
enum NotificationType { … STOCK_AVAILABLE }   // valor nuevo

model ProductStockSubscription {
  id         String   @id @default(cuid())
  userId     String
  productId  String
  createdAt  DateTime @default(now())
  notifiedAt DateTime?
  user       User     @relation(...)
  product    Product  @relation(...)
  @@unique([userId, productId])
  @@index([productId, notifiedAt])
}
```

Migración: tabla + valor de enum (`ALTER TYPE ... ADD VALUE`).

### D2. GraphQL (`typeDefs.ts` + resolvers `product.ts` / `user.ts`)

- `isSubscribedToStock(productId: ID!): Boolean!` en `Product`.
- `myStockSubscriptions: [StockSubscription!]!`
- `subscribeToStock(productId: ID!): Boolean!`
- `unsubscribeFromStock(productId: ID!): Boolean!`
- Auth: BUYER autenticado **y cliente oficial de la APK**. Reutilizar `unofficialClientRejectionReason()` (`lib/transport-v2/reject-unofficial-apk.ts`) + device-pass v2 → `403` “disponible solo en la app” para web.
- Rate-limit con el patrón existente.

### D3. Detección de “volvió el stock”

`lib/stock/stock-availability-events.ts`:

```ts
onStockBecameAvailable({ productId, previousAvailable, nextAvailable, tx })
```

- Dispara solo en la transición `previousAvailable <= 0 && nextAvailable > 0` y producto `isActive`.
- Encola el aviso **dentro de la transacción**; el envío va fuera (cron), para no bloquear checkout.

Puntos de enganche:

| Archivo | Caso |
| --- | --- |
| `product.ts` → `updateProductInventory` | ajuste +delta del vendedor |
| `product.ts` → `updateProduct` (`data.stock`) | edición absoluta |
| `lib/km-cero/sync-reservations-inventory.ts` (~484) | sincronización externa |
| `lib/lottery/*` | stock de lanzamiento |
| `incrementStockAfterOrderCancel` | **excluido** |

### D4. Entrega

- `lib/notifications/stock-subscriptions.ts` → `notifySubscribers(productId)`:
  - lee suscripciones con `notifiedAt = null`,
  - `dispatchNotification` por usuario (`STOCK_AVAILABLE`, `data: { productId, title, url }`) → persistencia + Redis + **push**,
  - marca `notifiedAt`, lote de 500, re-check de stock antes de enviar.
- Debounce de 60 s por producto (Redis `SET NX` o columna `nextAlertAfter`).
- Cron de barrido cada minuto en `lib/cron.ts` (seguro con 4 contenedores).

### D5. Retirar el broadcast global

- En `product.ts` (`updateProductInventory` ~1855, `launchHighDemandDrop` ~2043): quitar `dispatchBroadcastNotification({ topic:'stock' })` y llamar `onStockBecameAvailable(...)`.
- El Telegram al vendedor se mantiene.
- Nota de cambio en `docs/informacion/2026/09/13/prueba-notificaciones-app.md`.

**Aceptación D:** producto agotado con 3 suscriptores → sube stock → los 3 reciben (bandeja + push) una sola vez; una segunda subida sin volver a agotarse no repite.

---

## 4. Fase E — App: suscripción y UI

- `ProductModal.tsx`: con stock agotado, botón **«Avísame cuando vuelva»** (suscrito / desuscribir).
- `ProductCard.tsx`: badge opcional “te avisamos”.
- `src/api/shop.ts`: query/mutations + `queryKeys`.
- `NotificationsInboxModal`: icono/etiqueta `STOCK_AVAILABLE`; al tocar, abrir el producto.
- `AccountScreen`: “Mis avisos” con lista y quitar (opcional, E2).
- i18n `es.ts` / `en.ts` (respetar el test de tono).
- Invalidación de caché al recibir `STOCK_AVAILABLE`.

**Aceptación E:** con la app cerrada, el push abre el producto; con la app abierta, el stock se refresca.

---

## 5. Fase F — Navbar flotante que se esconde

### F1. Mecánica

- `src/navigation/TabBarVisibility.tsx`: contexto con `Animated.Value` (`translateY` 0 → `BOTTOM_PILL_HEIGHT + inset`), dirección, umbral 12 px, clamp y respeto a “reducir movimiento” (`AccessibilityInfo.isReduceMotionEnabled`).
- Hook `useHideOnScroll()` → `{ onScroll, scrollEventThrottle: 16 }`.
- `BottomPill` recibe `translateY`, envuelto en `Animated.View` con `useNativeDriver: true`.
- Al cambiar de tab: vuelve a 0 (siempre visible).

### F2. Enganches

- `ShopScreen` FlatList principal (el carrusel destacado no cuenta).
- `OrdersScreen` FlatList.
- `AccountScreen` ScrollView raíz (no los internos de paneles).
- Pantallas apiladas (OrderDetail, Checkout…) no muestran la pill: sin cambios.

### F3. Detalles

- Mantener `paddingBottom: BOTTOM_PILL_CONTENT_GAP`.
- `pointerEvents="none"` cuando está fuera.
- Test unitario del reducer de visibilidad y del respeto a reduce-motion.

**Aceptación F:** bajar oculta con animación; subir muestra; al cambiar de tab aparece; con reduce-motion no anima.

---

## 6. Qué va por OTA y qué exige APK nueva

| Cambio | OTA | APK nueva |
| --- | --- | --- |
| Backend (versiones, publicación, aviso, suscripciones) | — | — |
| Flujo de Actualizaciones + feedback + botón descarga | ✅ | |
| Descarga in-app con pausa/progreso/reintentos (JS) | ✅ | |
| Instalador del APK (`REQUEST_INSTALL_PACKAGES`) | | ✅ (una vez) |
| OTA silenciosa en login | ✅ | |
| UI de suscripción + inbox + i18n | ✅ | |
| Navbar hide-on-scroll | ✅ | |

---

## 7. Estimación

| Fase | Trabajo | Est. |
| --- | --- | --- |
| C | Cliente: feedback, OTAs, botón descarga, OTA en login, descarga in-app | 2–3 d |
| D | Suscripciones backend + hooks + cron | 3–4 d |
| E | UI suscripción + inbox | 1,5–2 d |
| F | Navbar hide-on-scroll | 1 d |
| — | QA en dispositivo | 1–2 d |

Backend de versiones/publicación/aviso: 2,5–3,5 d (ver `2026-12-14-descargas-desde-expo.md` §11).

---

## 8. Riesgos

1. **`REQUEST_INSTALL_PACKAGES` exige APK nueva** → la primera instalación es manual; después el flujo in-app queda completo.
2. **`runtimeVersion` por `appVersion`** → cualquier cambio nativo obliga a subir `version` y rebuild.
3. **URL del artefacto de EAS caducada** → `/api/app/download` redirige a URL fresca y la app reintenta al recibir 403/404.
4. **Push a todos** → lotes de 500 con reintento; no bloquear el POST del panel.
5. **Ruido de stock** → transición 0 → >0 + debounce 60 s obligatorios.
6. **`pnpm-lock.yaml` con cambios locales** en `kmcero-app`: no mezclar en commits del plan.
7. **Migraciones**: `20261213120000_fcm_settings` sigue sin aplicar en el servidor; las nuevas van con `prisma migrate deploy`.

---

## 9. Orquestación: coordinador + subagentes

Las oleadas, ramas, propiedad de archivos y reglas de integración están en `2026-12-14-descargas-desde-expo.md` §8.
En resumen: W0 congela contratos (`schema.prisma`, JSON de endpoints, SDL, claves i18n) y luego W1/W2 corren en paralelo con archivos disjuntos; la integración (`tsc`, jest, migraciones) la hace el coordinador.
