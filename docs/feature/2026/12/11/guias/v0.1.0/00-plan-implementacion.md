# Plan de implementación v0.1.0 — correcciones C1–C22

Fuente: plan Cursor `guias_v0.1.0_plan_e452e2fd.plan.md` + snapshot [v0.0.1](../../../../../../informacion/2026/12/11/guias/v0.0.1/README.md) + código vivo web (`tienda-virutal`) / app (`kmcero-app`, rama `dev-zurita`).

Índice: [README](../../../../../../informacion/2026/12/11/guias/v0.1.0/README.md) · [Matriz](../../../../../../informacion/2026/12/11/guias/v0.1.0/09-matriz-paridad-web-app.md) · [API](../../../../../../informacion/2026/12/11/guias/v0.1.0/02-api-rest.md) · [GraphQL](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md) · [Prisma](../../../../../../informacion/2026/12/11/guias/v0.1.0/04-schema-prisma.md) · [Seguridad](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md) · [Flujos](06-flujos-buyer.md) · [i18n/tema](07-i18n-theme-assets.md) · [Checklist](../../../../../../informacion/2026/12/11/guias/v0.1.0/08-checklist-puntos.md) · [Push gateway](10-push-gateway.md)

---

## Filosofía: paridad total (obligatoria)

La app oficial es una **extensión de la página**, no una “copia barata”. Misma experiencia buyer: lo que el comprador puede hacer y lo que la web **exige** debe estar en la app.

| Regla | Detalle |
| --- | --- |
| Paridad buyer | Todo mecanismo **activo** en web buyer es **requisito**, no “nice to have”. |
| Misma semántica | Mismos endpoints/mutations, mismos gates (email, CI, announcements, human-pass, captcha, attest/PoP). |
| Fuera de alcance | **Solo** wishlist (resolvers comentados) y cupones (no hay API buyer). |

---

## Contexto y reglas

- **Repo a modificar:** `kmcero-app`, rama **`dev-zurita`**.
- **Fuente de verdad de API/flujos:** estas guías (extraídas del backend KM CERO). No inventar endpoints.
- **Coordinación:** cada **punto** se reparte en **subpuntos** delegables en paralelo si no hay dependencia real.
- **Git:** al cerrar cada punto → commit en `dev-zurita` → review humana → OK merge a `main`.
- **Baseline:** v0.0.1 ya dejó tabs, FAB, gates, captcha modal, catálogo base, carrito expiry (campo), pedidos detalle, cuenta, SSE/OTA. Este plan **corrige** y **eleva a 1:1** (C1–C22).

```mermaid
flowchart TB
  P1[P1 Fixes criticos UX auth cart logout]
  P2[P2 Mas hub iconos contactos feedback]
  P3[P3 Notifs badge + push gateway]
  P4[P4 Theme global paleta web]
  P5[P5 Shop search sort filtros infinite]
  P6[P6 Product modal 1 a 1]
  P7[P7 Pedidos list + detail 1 a 1]
  P8[P8 Direcciones y contactos 1 a 1]
  P9[P9 Updates downloader]
  P10[P10 Loading errors i18n barrido]
  P1 --> P2 --> P3
  P2 --> P4
  P4 --> P5 --> P6
  P2 --> P7
  P2 --> P8
  P3 --> P9
  P5 --> P10
  P7 --> P10
```

---

## Decisiones fijas (no reabrir)

| Decisión | Valor | C |
| --- | --- | --- |
| Captcha error no-captcha | Cerrar modal + feedback en form (como web `onError`) | C5 |
| Timer carrito | Debajo de la lista, **encima del total** (como web `Cart-Drawer`) | C19 |
| Logout | Navegar a `login` (no shop) | C21 |
| Hub «Más» | Botones con iconos → pantallas hijas | C4 |
| Contactos | Telegram (URL env / fallback t.me) + email `mailto:` | C6 |
| Comentarios desarrollador | Placeholder (futuro formulario/correo) | C18 |
| Notifs UI | Campana arriba + badge unread (`9+`) | C2 |
| Push gateway | Doc ejecutable [10-push-gateway.md](10-push-gateway.md) | C3 |
| Tema | Default **system**; selector System / Claro / Oscuro; **toda** la app; paleta desde web oklch | C10, C11, C22 |
| Search tienda | Debajo del carrusel de destacados | C7 |
| Sort | Dropdown expandible `featured\|price-low\|price-high\|newest` | C8 |
| Filtros | Cat, precio min/max, marcas (vendedor), ratings 1–5 | C8 |
| Paginado | Primera página **7–10** + infinite + skeleton | C15 |
| Product modal | 1:1 `Producto-Modal.tsx` | C12 |
| Pedidos | Listado 1:1 `orders/page` + detalle 1:1 `orders/[id]` (imprimir/PDF, etc.) | C13 |
| Direcciones | Fix CRUD + UI 1:1 dialog web; **zip oculto/comentado** en UI | C1, C14, C20 |
| Updates | Info versión actual vs destino + downloader pause/resume/retry | C9 |
| Loading / errores | Toasts/inline + skeletons/spinners; i18n | C16, C17 |
| Auth gate catálogo | Login obligatorio por defecto (`requireLoginForShop()` = true) | — |
| Bottom tabs | **Tienda \| Pedidos \| Más** | — |
| Carrito | **FAB** flotante (no en header) | — |
| Fuentes | Geist + Molgan | — |
| Wishlist / cupones | **No implementar** | — |
| Eliminar cuenta | **Sin CTA** | — |

---

## Mapa C1–C22 → puntos

| C | Resumen | Punto |
| --- | --- | --- |
| C1 | Fix cargar/crear direcciones | P8 |
| C2 | Campana + badge unread arriba | P3 |
| C3 | Doc push gateway | P3 (+ [10](10-push-gateway.md)) |
| C4 | Más = botones iconos → pantallas | P2 |
| C5 | Captcha: cerrar modal en error no-captcha + feedback form | P1 |
| C6 | Telegram + email mailto | P2 / P8 |
| C7 | Search bajo destacados | P5 |
| C8 | Sort dropdown + filtros web | P5 |
| C9 | Updates info + pause/resume/retry | P9 |
| C10 | Theme system default | P4 |
| C11 | Dark/light en **toda** la app | P4 |
| C12 | ProductModal 1:1 | P6 |
| C13 | Orders list + detail 1:1 | P7 |
| C14 | Contactos + direcciones UI 1:1 | P8 |
| C15 | Infinite 7–10 + skeleton | P5 |
| C16 | Feedback errores claros | P10 |
| C17 | Loading skeletons/spinners | P10 |
| C18 | Comentarios desarrollador placeholder | P2 |
| C19 | Expiry carrito encima del total | P1 |
| C20 | Zip oculto/comentado en UI | P8 |
| C21 | Logout → login | P1 |
| C22 | Paleta oklch web → tokens RN | P4 |

---

## Punto 1 — Auth, captcha, carrito expiry, logout

| Subpunto | C | Descripción | Refs |
| --- | --- | --- | --- |
| **1.1** | C5 | Captcha modal: si error **no-captcha** (credenciales inválidas, etc.) → **cerrar modal** + `setError` / toast en form. Si es captcha → regenerar en modal (mantener abierto). Paridad web `app/login/page.tsx` `onError` (`if (!isCaptcha) setCaptchaDialogOpen(false)`). | [05](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md#captcha-gates) · [06#captcha-modal](06-flujos-buyer.md#captcha-modal) |
| **1.2** | C19 | Timer `CartItem.expiresAt`: mover UI a **debajo de la lista, encima del total** (hoy suele estar arriba). Web: `Cart-Drawer.tsx` pone `CartTimer` antes del bloque Total. | [03#carrito](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#carrito) · `CartDrawer.tsx` |
| **1.3** | C21 | Logout → navegar a `login` (no dejar en shop / tabs). Confirmar + `DELETE /api/auth/session` + clear SecureStore. | [05](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md) |

**Commit 1** con los tres subpuntos.

---

## Punto 2 — Hub «Más»

| Subpunto | C | Descripción | Refs |
| --- | --- | --- | --- |
| **2.1** | C4 | Secciones como **botones con iconos** que abren pantallas hijas (Perfil, Direcciones, Pedidos shortcut si aplica, Config, Contactos, …). No lista plana sin jerarquía. | `AccountScreen` / shell Más |
| **2.2** | C6 | Contactos: abrir Telegram (`NEXT_PUBLIC_TELEGRAM_SUPPORT_GROUP_URL` / fallback `https://t.me/+VHlKUA1KeWJmMmIx` → en app `EXPO_PUBLIC_TELEGRAM_SUPPORT_GROUP_URL` o constante alineada) vía app Telegram (`Linking`); email soporte (`mailto:` desde ban-contact / `adminEmail` / `NEXT_PUBLIC_SUPPORT_EMAIL`) vía app correo. | [06#contactos](06-flujos-buyer.md#contactos) · web `lib/support/telegram-support.ts`, `lib/security/ban-contact.ts` |
| **2.3** | C18 | Apartado «Comentarios al desarrollador» — **placeholder** (copy + CTA deshabilitado o “próximamente”; futuro formulario/correo). | i18n |

**Commit 2**.

---

## Punto 3 — Notificaciones + guía gateway

| Subpunto | C | Descripción | Refs |
| --- | --- | --- | --- |
| **3.1** | C2 | Icono campana **arriba** (header/top) + badge unread (`unreadNotificationsCount`; estilo `9+` si ≥10). | GraphQL [03#notificaciones](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#notificaciones) · top-bar web |
| **3.2** | C3 | Usar / mantener [10-push-gateway.md](10-push-gateway.md): stream, ack, health, JWT, since/Last-Event-ID, payload, Redis, env, checklist. Cliente app: `src/lib/notifications/sseClient.ts`. | [10](10-push-gateway.md) · [02#sse](../../../../../../informacion/2026/12/11/guias/v0.1.0/02-api-rest.md#sse) |
| **3.3** | — | Inbox mínimo: lista + mark-read / mark-all (paridad menú top-bar web). | `myNotifications`, mutations |

**Commit 3**.

---

## Punto 4 — Tema global + paleta marca

| Subpunto | C | Descripción | Refs |
| --- | --- | --- | --- |
| **4.1** | C10 | Default **system**; UI elige System / Light / Dark (no toggle binario). Persistencia. | [07](07-i18n-theme-assets.md) |
| **4.2** | C11 | Tokens dark/light aplicados a **todas** las pantallas (auth, shop, pedidos, más, modales, drawers) — no solo tab bar. | `ThemeProvider`, screens |
| **4.3** | C22 | Mapear oklch web (`tienda-virutal/app/globals.css`) → RN hex/aproximación: `background`, `foreground`, `primary`, `accent` dorado/ámbar, `destructive`, `muted`, `border`, `ring`, etc. | [07#paleta](07-i18n-theme-assets.md#paleta-oklch) |

**Commit 4**.

---

## Punto 5 — Tienda: búsqueda, sort, filtros, carga

| Subpunto | C | Descripción | Refs |
| --- | --- | --- | --- |
| **5.1** | C7 | Search **debajo** del carrusel de destacados (orden visual como web `shopSection`). | `ShopScreen` |
| **5.2** | C8 | Sort = **dropdown expandible** (no cycle tap). Valores: `featured` \| `price-low` \| `price-high` \| `newest`. | GraphQL `sortBy` · web Select |
| **5.3** | C8 | Filtros = web: categorías, precio min/max, marcas (vendedor `seller.name`), ratings 1–5. | [03#catalogo](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#catalogo) |
| **5.4** | C15 | `limit` inicial **7–10** + `onEndReached` / `hasNextPage`; skeleton en loading / red lenta. | products query |

**Commit 5**.

---

## Punto 6 — Modal producto 1:1 (C12)

Paridad visual/funcional con `tienda-virutal/components/dashboard/buyer/Producto-Modal.tsx` / shop:

- Galería / carrusel + overlay actions.
- Precio, rating, stock tier, descripción.
- Delivery options (SHIPPING / PICKUP / etc.) + selector qty (step / fractional).
- Add to cart (mismo camino ALTCHA + purchase-intent + opaca).
- Tabs reviews / límites diarios / lottery panel **si están activos en web** (no inventar APIs nuevas; reviews existen en web — incluir si el modal web las muestra).
- Gates: email verified bloquea add-to-cart con mensaje claro.

Refs: [06#product-modal](06-flujos-buyer.md#product-modal) · [03](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md).

**Commit 6**.

---

## Punto 7 — Pedidos 1:1 (C13)

| Subpunto | Descripción | Refs web |
| --- | --- | --- |
| **7.1** | Listado = cards/tabla web: estado, pago TM, cancel, QR, “Ver detalle”, banners TM pendientes / awaiting stock. | `app/dashboard/buyer/orders/page.tsx` |
| **7.2** | Detalle = comprobante web: imprimir/compartir PDF (o share nativo + print donde aplique), refund elegible, historial, PINs, ítems, totales, shipping, cancel. | `orders/[id]/page.tsx` (`window.print`, `RequestOrderRefundDialog`, `CancelOrderDialog`, `OrderQRCode`, `OrderPickupPins`) |

APIs: [03#pedidos](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#pedidos) · [02#pagos](../../../../../../informacion/2026/12/11/guias/v0.1.0/02-api-rest.md#pagos).

**Commit 7**.

---

## Punto 8 — Direcciones + contactos 1:1 (C1, C14, C20)

| Subpunto | C | Descripción |
| --- | --- | --- |
| **8.1** | C1, C14 | Fix cargar/crear direcciones (`myAddresses` + `createAddress` / `updateAddress` / `deleteAddress` / `setDefaultAddress`); UI dialog alineada a `contact-address-dialog.tsx` + listado `addresses/page.tsx`. |
| **8.2** | C20 | **Comentar/ocultar código postal** en form UI (schema/BD y Prisma `zipCode` sí existen; GraphQL puede aceptar vacío — UI buyer no lo pide). |
| **8.3** | C6, C14 | Pantalla contactos alineada (Telegram + email mailto). |

Input GraphQL prod: `AddressInput` con `name?`, `recipient`, `phone`, `street`, `city`, `state`, `zipCode`, `country`, `identityDocumentType`, `identityCard`, `isDefault?` — **no** `fullName`/`label` ni tipos `CreateAddressInput` inventados. Ver [03#direcciones](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#direcciones) · [04](../../../../../../informacion/2026/12/11/guias/v0.1.0/04-schema-prisma.md).

**Commit 8**.

---

## Punto 9 — Actualizaciones (C9)

- Mostrar **versión actual** vs **versión a instalar** (name/code).
- Descargador interno: progreso, **pausa/reanudar**, **reintentos** ante microcortes.
- Estrategia concreta según lo que ya exista:
  - **OTA:** `expo-updates` (`src/lib/updates/otaUpdates.ts`) — check / fetch / reload. Limitación: no es descarga APK con pause/resume de archivo.
  - **APK / force update:** `ForceUpdateScreen` + endpoint propuesto `GET /api/app/version` (fail-open). Si se descarga APK vía `FileSystem` + install intent Android, ahí van pause/resume/retry.
- Documentar en UI qué camino aplica (OTA vs store/APK).

Refs: [02#version](../../../../../../informacion/2026/12/11/guias/v0.1.0/02-api-rest.md#version) · `app.json` updates.

**Commit 9**.

---

## Punto 10 — Feedback loading/errores + barrido (C16, C17)

| Subpunto | C | Descripción |
| --- | --- | --- |
| **10.1** | C16 | Errores: toasts/inline claros (i18n); mapear códigos GraphQL/REST conocidos (auth, captcha, rate limit, stock). |
| **10.2** | C17 | Loading: skeletons/spinners al estilo web (`PageLoader`, pulse grid catálogo, etc.). |
| **10.3** | — | Barrido i18n de strings nuevos (parity es/en). |

**Commit 10**.

---

## Confirmaciones irreversibles (transversal)

En el punto donde nace la acción: quitar ítem carrito, cancel/refund, borrar dirección, logout, borrar notificación.

---

## Fuera de alcance

- **Wishlist** — resolvers buyer comentados.
- **Cupones** — no hay API buyer.
- Endpoints **PROPUESTA** (`POST /api/auth/refresh`, `GET /api/app/version`, push-token): fail-open; no asumir prod.
- Cambiar backend salvo incompatibilidad de schema (entonces documentar y adaptar cliente).

---

## Subagentes: cómo repartir

| Punto | Paralelizable | Serializar |
| --- | --- | --- |
| 1 | 1.2 cart UI \|\| 1.3 logout | 1.1 captcha error path |
| 2 | 2.2 contactos \|\| 2.3 placeholder | 2.1 hub primero |
| 3 | 3.1 badge \|\| 3.3 inbox | QA stream con doc 10 |
| 4 | tokens \|\| provider | barrido pantallas tras tokens |
| 5 | search \|\| sort \|\| filtros \|\| infinite | layout orden visual |
| 6 | — | modal completo tras P5 |
| 7 | listado \|\| detalle | acciones con confirm |
| 8 | dirs \|\| contactos | zip hide con form |
| 9 | OTA copy \|\| APK downloader | según plataforma |
| 10 | errores \|\| skeletons \|\| i18n | merge final |
