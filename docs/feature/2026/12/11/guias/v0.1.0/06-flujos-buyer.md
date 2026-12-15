# Flujos buyer end-to-end (web → API → app) — v0.1.0

[Índice](../../../../../../informacion/2026/12/11/guias/v0.1.0/README.md) · [Plan](00-plan-implementacion.md) · [Matriz](../../../../../../informacion/2026/12/11/guias/v0.1.0/09-matriz-paridad-web-app.md) · [API](../../../../../../informacion/2026/12/11/guias/v0.1.0/02-api-rest.md) · [GraphQL](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md) · [Checklist](../../../../../../informacion/2026/12/11/guias/v0.1.0/08-checklist-puntos.md) · [Push](10-push-gateway.md)

Para cada flujo: pasos UI web, APIs, estado app y **target** de corrección C1–C22.

---

## Captcha modal (login / registro) {#captcha-modal}

### Web

1. Form email/password **sin** captcha en el card.
2. CTA → abre `Dialog` “Verificación de seguridad” + SVG (+ Turnstile si aplica).
3. Confirm → mutation opaca.
4. `onError`: si **no** es captcha → cierra dialog + error en form; si es captcha → regenera.

Evidencia: `app/login/page.tsx`, `app/registro/page.tsx`.

### App baseline

- Form limpio + `CaptchaVerifyModal` post-CTA.
- **Gap C5:** alinear cierre de modal en errores no-captcha + feedback form.

### Target

| Caso | Comportamiento |
| --- | --- |
| Credenciales inválidas / ban / red | Cerrar modal; mensaje en form (+ toast) |
| Captcha wrong / regenerate | Mantener modal; nuevo SVG |
| ACCOUNT_BANNED | Flujo ban (como web) |

Seguridad: [05#captcha-gates](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md#captcha-gates).

---

## Login / registro / Google / logout

| Flujo | APIs | Target v0.1.0 |
| --- | --- | --- |
| Login | captcha + opaca `ops[0]` + SecureStore | C5 |
| Registro | captcha + opaca `ops[1]` + registration-status | C5 |
| Google | `POST /api/auth/google` + x-dp/PoP | Flag existente |
| Logout | `DELETE /api/auth/session` + clear | **C21** → navegar `login` |

---

## Gates buyer post-login {#gates-buyer}

Orden típico: CI gate → email banner → announcements. Ya en `BuyerSessionGates` (baseline). Mantener; no reabrir salvo regresión.

---

## Shop + search + sort + filtros + paginación {#shop}

| Paso | Web (`shopSection.tsx`) | Target app |
| --- | --- | --- |
| Destacados | Carrusel `featuredProducts` | Mantener |
| Search | Bajo destacados | **C7** |
| Sort | Select `featured\|price-low\|price-high\|newest` | **C8** dropdown |
| Filtros | Cat, precio, marcas, ratings | **C8** |
| Lista | Infinite / páginas | **C15** limit 7–10 + skeleton |

APIs: [03#catalogo](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#catalogo) + `/api/media`.

---

## Modal producto {#product-modal}

Paridad **C12** con `Producto-Modal.tsx`:

1. Abrir desde card / deep link producto.
2. Galería, precio, rating, stock tier, description.
3. Delivery options + qty (step / fractional).
4. Add to cart (sync → ALTCHA → purchase-intent → opaca) con gate email.
5. Tabs reviews / lottery / límites diarios **si el modal web los muestra**.

---

## Carrito + expiry + cola {#carrito--expiry}

| Paso | Web | App target |
| --- | --- | --- |
| Add | ALTCHA + PI + opaca | Mantener |
| Query | `myCartShop` + `items.expiresAt` | Ya en selection |
| Timer | Debajo lista, encima total | **C19** |
| Cola | `cartReservationJob` | Mantener UX |
| Quitar ítem | Confirmación | Mantener |

---

## Checkout Transfermóvil {#checkout-transfermovil}

Dirección + createOrder opaco / `client/pay` + open TM + poll. Mantener; pulir en P7 retomar pago.

---

## Pedidos list / detail {#pedidos}

### Listado (C13 / P7.1)

Web: `orders/page.tsx` — cards/tabla, badges estado/pago, QR, cancel, banners TM, “Ver detalles”.

### Detalle (C13 / P7.2)

Web: `orders/[id]/page.tsx` — comprobante, `window.print`, QR, PINs, ítems, totales, shipping, cancel, refund dialog, historial TM.

App: elevar `OrdersScreen` + `OrderDetailScreen` a 1:1 (share/print nativo donde aplique).

---

## Direcciones {#direcciones}

| Paso | Web | Target |
| --- | --- | --- |
| List / CRUD | `addresses/page` + dialog | **C1** fix + **C14** UI 1:1 |
| Campos GraphQL | `name?`, `recipient`, `phone`, `street`, `city`, `state`, `identityCard`, `zipCode`, `country` | UI mapea a label/fullName/line1…; sin aliases inventados en query |
| Zip | Existe en BD/`String!`; UI no lo pide | **C20** ocultar UI; cliente envía default |

Ops: `myAddresses`, `createAddress`, `updateAddress`, `deleteAddress`, `setDefaultAddress` — [03#direcciones](../../../../../../informacion/2026/12/11/guias/v0.1.0/03-graphql.md#direcciones).

---

## Contactos {#contactos}

| Canal | Fuente | App |
| --- | --- | --- |
| Telegram | `NEXT_PUBLIC_TELEGRAM_SUPPORT_GROUP_URL` o fallback `https://t.me/+VHlKUA1KeWJmMmIx` (`lib/support/telegram-support.ts`) | `Linking.openURL` (**C6**) |
| Email | `getBanContactInfo()` → `adminEmail` / `ADMIN_EMAIL` / `SMTP_USER` / `NEXT_PUBLIC_SUPPORT_EMAIL` | `mailto:` (**C6**) |

Pantalla en hub Más (**C4** / **C14**). Placeholder comentarios desarrollador (**C18**).

---

## Announcements {#announcements}

Baseline: active + ack modal. Sin cambio de contrato.

---

## Notificaciones SSE / inbox {#notificaciones}

| Paso | Target |
| --- | --- |
| Stream | [10-push-gateway.md](10-push-gateway.md) — cliente `sseClient.ts` |
| Campana + badge | **C2** `unreadNotificationsCount` estilo `9+` |
| Inbox | mark-read / lista (**P3.3**) |
| Ack SSE | `POST /api/notifications/ack` |

---

## Tema {#tema}

Default **system**; selector System / Light / Dark; tokens oklch web en **toda** la app (**C10/C11/C22**). Ver [07](07-i18n-theme-assets.md).

---

## Updates {#updates}

| Camino | Qué hay | Target C9 |
| --- | --- | --- |
| OTA | `expo-updates` / `otaUpdates.ts` | Mostrar versiones; límites (sin pause archivo) |
| APK / force | `ForceUpdateScreen` + propuesta `/api/app/version` | Downloader pause/resume/retry |

---

## Loading / errores {#loading-errores}

**C16/C17:** toasts/inline i18n + skeletons/spinners (estilo `PageLoader` / pulse grid web). Barrido i18n en P10.
