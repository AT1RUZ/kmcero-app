# Plan de implementación — KM CERO app (Puntos 1–10)

Fuente: plan Cursor `plan_app_km_cero_b3124a1c.plan.md` + commit `d5bbdb5` en `dev-zurita` + código vivo web (`tienda-virutal`) / app.

Índice: [README](./README.md) · [Matriz paridad](./09-matriz-paridad-web-app.md) · [API](./02-api-rest.md) · [GraphQL](./03-graphql.md) · [Prisma](./04-schema-prisma.md) · [Seguridad](./05-seguridad.md) · [Flujos](./06-flujos-buyer.md) · [i18n/tema](./07-i18n-theme-assets.md) · [Checklist](./08-checklist-puntos.md)

---

## Filosofía: paridad total (obligatoria)

La app oficial es una **extensión de la página**, no una “copia barata”. Misma experiencia buyer: lo que el comprador puede hacer y lo que la web **exige** (gates, avisos, carrito, pedidos, cuenta, seguridad humana) debe estar en la app.

| Regla | Detalle |
| --- | --- |
| Paridad buyer | Todo mecanismo **activo** en web buyer es **requisito del plan**, no “nice to have” ni “luego si hay tiempo”. |
| Misma semántica | Mismos endpoints/mutations, mismos gates (email, CI, announcements, human-pass, captcha, attest/PoP). |
| Fuera de alcance | **Solo** lo que la web tampoco tiene activo: wishlist (resolvers GraphQL buyer comentados) y cupones (no hay API buyer). Ver [fuera de alcance](#fuera-de-alcance) y [matriz](./09-matriz-paridad-web-app.md). |

**No** tratar avisos del sitio, verificación de email, carnet, Google Auth, cancel/refund, expiry/cola de carrito o notificaciones como “gaps opcionales al final”: son **obligatorios** (ubicados en puntos concretos abajo).

---

## Contexto y reglas

- **Repo a modificar:** `kmcero-app`, rama **`dev-zurita`**.
- **Fuente de verdad de API/flujos:** backend KM CERO (repo web `tienda-virutal`). No inventar endpoints.
- **Coordinación:** cada **punto** se reparte en **subpuntos** delegables a subagentes en paralelo si no hay dependencia real.
- **Git:** al cerrar cada punto → commit en `dev-zurita` → review humana → OK merge a `main`.
- **Navegación actual:** switch de pantallas en `App.tsx` + tipos en `src/navigation/types.ts` (sin React Navigation hoy). El Punto 2 introduce shell con bottom bar sin forzar librería nueva salvo necesidad.

```mermaid
flowchart TB
  subgraph commits [Commits en dev-zurita]
    P1[1 Acceso parcial + captcha modal]
    P2[2 Nav tabs FAB]
    P3[3 Identidad visual]
    P4[4 i18n]
    P5[5 Gates buyer]
    P6[6 Catalogo]
    P7[7 Expiry carrito]
    P8[8 Pedidos detalle]
    P9[9 Cuenta]
    P10[10 Google notifs config]
  end
  P1 --> P2 --> P3 --> P4
  P2 --> P5
  P4 --> P5
  P4 --> P6
  P4 --> P7
  P5 --> P6
  P2 --> P8
  P2 --> P9
  P9 --> P10
  P5 --> P10
```

---

## Decisiones fijas (no reabrir)

| Decisión | Valor |
| --- | --- |
| Auth gate catálogo | Login obligatorio por defecto (`requireLoginForShop()` = true; alinea `PUBLIC_SHOP_ENABLED` off) |
| Captcha login/registro | **Modal grande** tras pulsar «Iniciar sesión» / «Crear cuenta»; **no** embebido en el form (paridad web). Ver [P1.5](#p15-captcha-modal) |
| Bottom tabs | **Tienda \| Pedidos \| Más (cuenta)** |
| Carrito | **FAB** flotante arriba-derecha del tab bar (no en el header) |
| Paginado catálogo | **Infinite scroll** (`onEndReached`, `offset`/`limit`, `hasNextPage`) |
| Fuentes | **Geist** (sans) + **Molgan** (brand); sustituir Exo |
| Tema | Claro / oscuro / system con persistencia |
| Gates buyer | Email verified UX + CI gate + announcements: **obligatorios** (Punto 5) |
| Wishlist | **No implementar** (resolvers web comentados / fuera de alcance) |
| Cupones | **No existen** en backend → no inventar |
| Eliminar cuenta | **Sin CTA** en UI buyer (Punto 1 ya quitó el botón) |
| Confirmaciones irreversibles | En el punto donde nace la acción (cancel/refund, borrar dirección, logout, quitar ítem carrito) |

---

## Punto 1 — Acceso obligatorio, limpieza, teclado (+ follow-up captcha)

**Estado: HECHO PARCIALMENTE** — commit `d5bbdb5` cubre 1.1–1.4. **Pendiente follow-up 1.5** (captcha modal).

| Subpunto | Descripción | Archivos clave | Estado |
| --- | --- | --- | --- |
| **1.1** Auth gate shop | Default `requireLoginForShop()` → true; boot anónimo → `login`; post-login → `shop`. Ver [seguridad](./05-seguridad.md#catalog-auth). | `src/api/config.ts`, `src/auth/guards.ts`, `.env.example` | Hecho `d5bbdb5` |
| **1.2** Quitar eliminar cuenta | Remover botón/flujo UI y copy i18n. | `src/screens/AccountScreen.tsx` | Hecho `d5bbdb5` |
| **1.3** Quitar “modo desarrollo” visible | Barrido UI/copy DEV; `ErrorBoundary` sin detalle técnico en builds de usuario; logs `__DEV__` solo consola. | Varios UI | Hecho `d5bbdb5` |
| **1.4** Keyboard | `KeyboardAvoidingView` + scroll en auth y formularios. | shells auth, recover, modals checkout/address, cuenta | Hecho `d5bbdb5` |
| **1.5** Captcha modal {#p15-captcha-modal} | Paridad web: form **sin** captcha embebido; al submit → **modal/popup grande** con SVG captcha → luego mutation auth. | `LoginScreen`, `RegisterScreen`, `useCaptcha`, `SvgCaptchaBox` | **Pendiente** |

### 1.5 Captcha modal — web actual vs app vs target

| | Web (`tienda-virutal`) | App hoy (`kmcero-app`) | Target app |
| --- | --- | --- | --- |
| Form login/registro | Solo email/password (+ Google); **sin** captcha en el card | Captcha SVG **embebido** bajo el form (`useCaptcha(..., true)` + `SvgCaptchaBox`) | Form limpio; captcha **solo** en modal |
| Tras CTA | `onSubmit` abre `Dialog` “Verificación de seguridad” (`captchaDialogOpen`); carga SVG (y Turnstile si está configurado en web) | Submit directo con `svgCaptchaId` / `svgCaptchaAnswer` del form | Tras «Iniciar sesión» / «Crear cuenta» → modal **grande** → completar captcha → auth |
| Evidencia web | `app/login/page.tsx`, `app/registro/page.tsx` (`Dialog` + `SvgCaptchaField`) | `src/screens/LoginScreen.tsx`, `RegisterScreen.tsx` | Misma UX de gate humano post-CTA |
| API | Misma: `GET captcha?purpose=` + mutation opaca con `svgCaptchaId` / `svgCaptchaAnswer` | Igual vía `fetchCaptcha` / `opaqueMutation` | Sin cambiar contrato servidor; solo UX |

**Nota Turnstile:** en web puede aparecer **dentro del mismo modal** si el cliente Turnstile está configurado. La app oficial documentada sigue el camino **SVG + attest/PoP**; no inventar Turnstile nativo salvo que el backend lo exija explícitamente al cliente app.

Detalle de flujo: [06-flujos-buyer.md#captcha-modal](./06-flujos-buyer.md#captcha-modal) · seguridad: [05-seguridad.md#captcha-gates](./05-seguridad.md#captcha-gates).

**Commit follow-up 1.5** (o commit 1b) al cerrar el modal; no dar P1 por cerrado del todo hasta entonces.

---

## Punto 2 — Barra inferior, FAB carrito y menú cuenta

**Estado: pendiente.** Puede avanzar en paralelo al 1.5 si no toca pantallas auth; ideal tras o junto al follow-up captcha.

| Subpunto | Descripción | Refs |
| --- | --- | --- |
| **2.1** Bottom tab shell | Contenedor autenticado con 3 tabs; estado de tab + stack ligero para detalle pedido (P8). | `App.tsx`, `src/navigation/types.ts` |
| **2.2** FAB carrito | Flotante sobre la barra, derecha; abre `CartDrawer`; badge de ítems. | `src/components/shop/CartDrawer.tsx` |
| **2.3** Vaciar navbar shop | Quitar pedidos / logout / carrito del header; dejar marca + mínimo. | `src/components/shop/ShopHeader.tsx` |
| **2.4** Icono cuenta = web | Avatar si hay foto; si no, icono User (`person-outline` en círculo). | Web: `components/top-bar.tsx` |

**Commit 2** con navegación usable (cuenta puede seguir mínima hasta P9).

---

## Punto 3 — Icono app, fuentes y tema

**Estado: pendiente.** Tras P2.

| Subpunto | Descripción | Refs |
| --- | --- | --- |
| **3.1** Icono | Regenerar `assets/icon.png`, adaptive Android, splash alineados al logo KM CERO. | `app.json`, assets |
| **3.2** Fuentes | Sustituir Exo por **Geist**; conservar **Molgan**; carga en `App.tsx`. | `src/theme/typography.ts`; web `styles/globals.css` |
| **3.3** Tema claro/oscuro | Tokens dark; provider + persistencia; toggle real; StatusBar dinámico. | `src/theme/colors.ts` |

Detalle: [07-i18n-theme-assets.md](./07-i18n-theme-assets.md).

---

## Punto 4 — Traducciones incompletas

**Estado: pendiente.** Tras P3 (también aplica a copy de P1–P3 y 1.5).

| Subpunto | Descripción |
| --- | --- |
| **4.1** Auditoría | Strings hardcodeados (VerifyEmail, “Volver atrás”, UIs nuevas, copy del modal captcha / gates). |
| **4.2** Completar `es.ts` / `en.ts` | Paridad vía `src/i18n/i18n.parity.test.ts`. |
| **4.3** Convención | Todo texto nuevo de puntos siguientes entra por i18n. |

---

## Punto 5 — Gates buyer (email, carnet, avisos) {#punto-5-gates}

**Estado: pendiente.** **Obligatorio temprano** (tras P2 + P4; no dejarlo “para el final”). Paridad con gates web activos.

| Subpunto | Descripción | Refs web / app |
| --- | --- | --- |
| **5.1** Email verified | Banner / bloqueo de compra si `emailVerified === false` (web: `email-verification-banner`, producto modal). App ya filtra queries con `emailVerified` en varios hooks; falta UX persistente paridad. | `components/email-verification-banner.tsx`; app `AuthContext` / `guards.ts` |
| **5.2** Carnet identidad (CI) | Gate modal no descartable: buyer sin `identityCard` debe registrar CI (`setBuyerIdentityCard`) o logout. | Web: `components/buyer-identity-card-gate.tsx`; app: **sin UI CI hoy** |
| **5.3** Avisos del sitio | `GET /api/announcements/active` + `POST /api/announcements/ack`; cola modal NEWS/WARNING/ALERT post-sesión (como `site-announcement-gate`). **No opcional.** | [02#announcements](./02-api-rest.md#announcements); endpoints ya en `src/api/endpoints.ts` |

Ver [05-seguridad.md#email-ci-gates](./05-seguridad.md#email-ci-gates) · [06#announcements](./06-flujos-buyer.md#announcements) · [matriz](./09-matriz-paridad-web-app.md).

**Commit 5** con los tres gates usables en sesión buyer.

---

## Punto 6 — Catálogo: destacados, filtros y paginado

**Estado: pendiente.** Tras P4 (y preferible tras P5 para no saltarse gates al comprar).

| Subpunto | Descripción | Refs |
| --- | --- | --- |
| **6.1** Fotos destacados | Resolución `images` vía `/api/media`; carrusel `featuredProducts`. | `ShopScreen.tsx`, [GraphQL](./03-graphql.md#catalogo) |
| **6.2** Filtros | Marcas, ratings, rango precio (`productPriceBounds`, args `brands`/`ratings`/`minPrice`/`maxPrice`). UI sheet móvil. | Ya parcialmente en queries app |
| **6.3** Infinite scroll | `onEndReached` + `offset`/`limit` + `hasNextPage` (hoy offset fijo 0 / limit 24). | Misma idea que `OrdersScreen` |

---

## Punto 7 — Expiry del carrito (+ cola reserva)

**Estado: pendiente.** Puede ir en paralelo con P6 tras P4.

Hoy la app **no pide** `expiresAt` en ítems (`CART_SHOP_FIELDS` en `src/api/shop.ts`). La web sí en `CartItem` (`lib/graphql/queries/shop-cart.ts`) y muestra timer. Poll de cola: app ya tiene `cartReservationJob` / `jobPoll.ts` — asegurar UX paridad cuando el add/update devuelve `job`.

| Subpunto | Descripción |
| --- | --- |
| **7.1** GraphQL | Añadir `expiresAt` al selection set de **CartItem** (no al `Cart` raíz); normalizar en `normalizeCartShop`. Schema: `CartItem.expiresAt: DateTime` (resolver lee `ProductReservation`). |
| **7.2** UI expiry | Countdown en `CartDrawer.tsx` (reusar `src/lib/cartExpiry.ts`); al expirar, refetch/limpiar. |
| **7.3** Cola reserva | UX cuando `cartReservationJob` está `QUEUED`/`PROCESSING` (poll existente); mensajes de espera/error como web. |

Ver [03-graphql.md#carrito](./03-graphql.md#carrito) y [06-flujos-buyer.md#carrito](./06-flujos-buyer.md#carrito--expiry).

---

## Punto 8 — Pedido = pantalla aparte

**Estado: pendiente.** Tras P2 (tabs).

| Subpunto | Descripción |
| --- | --- |
| **8.1** `OrderDetailScreen` | Sustituir modal; ruta desde tab Pedidos; campos según detalle web (estado, ítems, shipping, totales, TM, PIN/QR, fechas). |
| **8.2** Acciones | `cancelOrder` + motivo; `requestOrderRefund` / eligibility; retomar pago Transfermóvil. **Obligatorias** (paridad web). |
| **8.3** Confirmaciones | Diálogos irreversibles al estilo cancel-order web. |

Hoy: listado en `OrdersScreen.tsx` + selection sets degradables en `src/api/orders.ts`. Falta pantalla detalle completa y mutaciones cancel/refund en cliente.

---

## Punto 9 — Sección cuenta

**Estado: pendiente.** Tras P2.

| Subpunto | Descripción |
| --- | --- |
| **9.1** Perfil/avatar | Ver datos; cambiar imagen (hoy long-press en header → mover aquí). Upload: [REST upload-image](./02-api-rest.md#upload-y-media). |
| **9.2** Direcciones | CRUD ya parcialmente en `src/api/shop.ts` (`myAddresses`, create/update/delete/setDefault); UI completa + confirmación al borrar. **Obligatorio.** |
| **9.3** Cambiar contraseña | Mutation `changePassword`; manejo cuenta solo-Google. **Obligatorio.** |
| **9.4** Sesión y legales | Logout con confirmación; enlace privacidad; **sin** eliminar cuenta. |
| **9.5** Entradas de navegación | Atajos que salían del navbar. |

---

## Punto 10 — Google Auth, notificaciones, config/OTA y límites

**Estado: pendiente.** Tras P9 (y P5 gates ya en producción de sesión).

| Subpunto | Descripción |
| --- | --- |
| **10.1** Google Auth | Paridad `POST /api/auth/google`; flags + Client IDs; quitar TODO en `src/auth/googleOAuth.ts`. Hoy `EXPO_PUBLIC_ENABLE_GOOGLE_AUTH=false`. **Obligatorio** si está activo en web. |
| **10.2** Notificaciones | Probar SSE (`src/lib/notifications/sseClient.ts`), banners locales, opt-in push; inbox mínimo `myNotifications` / mark-read si el menú web lo expone. Push token register es **propuesta** backend. |
| **10.3** Config / OTA | Tema (si no quedó solo en P3), versión app, **Buscar actualizaciones** con `expo-updates` (`checkForUpdateAsync` / `fetchUpdateAsync`). `app.json` ya tiene `checkAutomatically: ON_LOAD`. |
| **10.4** Límites diarios / abuse | Respetar errores/UX de cupos diarios por producto/identidad cuando el backend los aplica (`dailyMaxQuantityPerUser` / contact-identity). No inventar reglas en cliente. |
| **10.5** Human-pass / attest buyer | Renovación UX de `x-cs` (captcha renew) y re-attest sin degradar PoP; barrido final de confirmaciones destructivas. |

**No** wishlist ni cupones (fuera de alcance explícito).

---

## Confirmaciones irreversibles (transversal)

Se implementan **en el punto donde nace la acción**:

- P7/P9: quitar ítem carrito
- P8: cancel / refund
- P9: borrar dirección / logout
- P10: barrido final de modificar/eliminar sin `Alert`/`ConfirmDialog`

---

## Fuera de alcance {#fuera-de-alcance}

Solo lo que la web **tampoco** ofrece activo al buyer:

- **Wishlist** — schema Prisma / typeDefs existen; resolvers buyer **comentados** en `lib/graphql/schema/resolvers/index.ts` (`// import wishlistResolvers`). No activar en app.
- **Cupones** — no hay modelo/API buyer usable → no inventar.
- Cambiar backend salvo descubrir incompatibilidad de schema (entonces documentar y adaptar cliente).
- Merge a `main` solo tras OK humano por punto.
- Endpoints marcados **PROPUESTA** en el catálogo de la app (`POST /api/auth/refresh`, `GET /api/app/version`, push-token): fail-open en cliente; no asumir que existen en prod.

Todo lo demás buyer-activo (avisos, CI, email, Google, carrito expiry/cola, cancel/refund, direcciones, password, notificaciones, human-pass) está **dentro** del plan como requisito.

---

## Subagentes: cómo repartir

| Punto | Paralelizable | Serializar |
| --- | --- | --- |
| 1.5 | — | Modal login \|\| register (mismo patrón) |
| 2 | 2.1 shell vs 2.4 icono | 2.2 FAB y 2.3 header **después** de 2.1 |
| 3 | 3.1 icono \|\| 3.2 fuentes \|\| 3.3 tema | — |
| 4 | auditoría \|\| completar claves | merge final en un commit |
| 5 | email banner \|\| CI gate \|\| announcements | integración post-login ordenada (CI → avisos, etc.) |
| 6 | 6.1 fotos \|\| 6.2 filtros \|\| 6.3 scroll | — |
| 7 | 7.1 GraphQL luego 7.2 UI; 7.3 cola | 7.2 necesita 7.1 |
| 8 | 8.1 screen \|\| 8.2 acciones | 8.3 con acciones |
| 9 | perfil \|\| direcciones \|\| password | shell cuenta primero |
| 10 | Google \|\| notifs \|\| OTA \|\| límites | integración final |
