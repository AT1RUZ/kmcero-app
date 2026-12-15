# Flujos buyer end-to-end (web → API → app)

[Índice](../../../../../../informacion/2026/12/11/guias/v0.0.1/README.md) · [Plan](00-plan-implementacion.md) · [Matriz paridad](../../../../../../informacion/2026/12/11/guias/v0.0.1/09-matriz-paridad-web-app.md) · [API](../../../../../../informacion/2026/12/11/guias/v0.0.1/02-api-rest.md) · [GraphQL](../../../../../../informacion/2026/12/11/guias/v0.0.1/03-graphql.md) · [Checklist](../../../../../../informacion/2026/12/11/guias/v0.0.1/08-checklist-puntos.md)

Para cada flujo: pasos UI web, APIs involucradas, estado en app y **requisitos de paridad** (no “opcionales”).

Filosofía: la app es **extensión de la página** — ver [plan §filosofía](00-plan-implementacion.md) y [matriz](../../../../../../informacion/2026/12/11/guias/v0.0.1/09-matriz-paridad-web-app.md).

---

## Captcha modal (login / registro) {#captcha-modal}

**Requisito P1.5** — paridad con web. El form **no** lleva captcha embebido.

### Web actual

1. Usuario completa email/password en `/login` o `/registro`.
2. Pulsa «Iniciar sesión» / crear cuenta → `onSubmit` guarda pending data, limpia captcha y abre `Dialog` (`captchaDialogOpen`).
3. Modal “Verificación de seguridad” con `SvgCaptchaField` (purpose login/register). Si Turnstile está configurado en web, también va **en el modal**.
4. Confirmación en el dialog → mutation opaca con `svgCaptchaId` / `svgCaptchaAnswer` (+ `turnstileToken` si aplica).
5. Evidencia: `app/login/page.tsx`, `app/registro/page.tsx`.

### App hoy

1. `LoginScreen` / `RegisterScreen` muestran `SvgCaptchaBox` **dentro** del formulario.
2. `useCaptcha(purpose, true)` auto-carga al montar.
3. Submit envía captcha del form de inmediato (sin modal).

### Target app

1. Form solo credenciales (+ enlace registro/recuperar / Google cuando P10).
2. Tras CTA → **modal/popup grande** con captcha SVG (carga al abrir; refresh; teclado usable).
3. Confirmar en modal → misma auth API que hoy.
4. Errores `CAPTCHA_WRONG` / `CAPTCHA_REGENERATE` → regenerar en el modal (sin volver a embeber en el form).

| | Web | App hoy | Target |
| --- | --- | --- | --- |
| Captcha en form | No | Sí | No |
| Modal post-CTA | Sí | No | Sí (grande) |
| API | `GET captcha` + opaca login/register | Igual | Igual |

Seguridad: [05#captcha-gates](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md#captcha-gates).

---

## Login (email/password)

| Paso | Web | App |
| --- | --- | --- |
| 1 | Formulario login (sin captcha en card) | `LoginScreen` (hoy con captcha embebido → P1.5) |
| 2 | Modal captcha | Target: modal; hoy: form |
| 3 | Mutation opaca `x9f2a` / `ops[0]` envelope w0 | `opaqueMutation('login')` |
| 4 | Guarda JWT; `POST /api/auth/session` cookie | SecureStore JWT + humanPass |
| 5 | Redirect shop + gates | Navigate `shop` (guards) → luego **P5** gates |

**Estado app:** auth núcleo OK; KeyboardAvoiding = P1.1–1.4 hecho (`d5bbdb5`). Captcha UX = **pendiente P1.5**.

**También obligatorio:** renovación UX human-pass (P10.5); refresh JWT sigue siendo propuesta.

---

## Google Auth

| Paso | Web | App |
| --- | --- | --- |
| 1 | Google Identity / OAuth | `expo-auth-session` (`googleOAuth.ts`) |
| 2 | `POST /api/auth/google` + x-dp/PoP | Mismo endpoint |
| 3 | Sesión JWT | SecureStore |

**Estado app:** código parcial; **`EXPO_PUBLIC_ENABLE_GOOGLE_AUTH=false`** y TODO “más adelante”.

**Requisito → Punto 10.1:** habilitar flags, Client IDs, quitar TODO, paridad login/register mode (activo en web ⇒ obligatorio en app).

---

## Registro

| Paso | Web | App |
| --- | --- | --- |
| 1 | Form sin captcha embebido → modal | `RegisterScreen` (captcha embebido → P1.5) |
| 2 | Opaca `x9f2b` | `opaqueMutation('register')` |
| 3 | Si `registrationEnabled=false` | `GET registration-status` + UI bloqueo |
| 4 | Verificar email | Deep link / `VerifyEmailScreen` + **P5.1** banner |

**Estado app:** flujo base existe. Banner persistente “verifica email” = **P5.1** (obligatorio).

---

## Gates buyer post-login {#gates-buyer}

Orden típico web tras autenticarse:

1. **CI gate** — `BuyerIdentityCardGate`: modal no cerrable sin CI o logout (`setBuyerIdentityCard`).
2. **Email** — banner si `emailVerified === false`; compras/verified-only features bloqueadas.
3. **Announcements** — `SiteAnnouncementGate`: cola de avisos no ackeados.

| Gate | Web | App hoy | Punto |
| --- | --- | --- | --- |
| CI | `components/buyer-identity-card-gate.tsx` | Sin UI | **P5.2** |
| Email | `email-verification-banner` + checks | Queries gated; UX incompleta | **P5.1** |
| Avisos | `site-announcement-gate.tsx` | Sin UI | **P5.3** |

Detalle seguridad: [05#email-ci-gates](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md#email-ci-gates).

---

## Shop + filtros + paginación + destacados {#shop}

| Paso | Web | App |
| --- | --- | --- |
| 1 | `/dashboard/buyer/shop` + `shopSection` | `ShopScreen` |
| 2 | `shopPageBootstrap` (categorías, featured, priceBounds) | Mismo query (selection más corta) |
| 3 | `products` con filtros | Query lista; **UI filtros incompleta** |
| 4 | Infinite / paginado | **offset fijo** hoy → **P6.3** infinite scroll |
| 5 | Imágenes vía media/CDN | **P6.1** arreglar carrusel featured |
| 6 | Auth catalog | P1: login required |

APIs: GraphQL (+ media GET). Ver [03#catalogo](../../../../../../informacion/2026/12/11/guias/v0.0.1/03-graphql.md#catalogo).

**Requisitos → Punto 6:** fotos destacados, sheet filtros (marcas/ratings/precio), infinite scroll.

---

## Carrito + expiry + cola {#carrito--expiry}

| Paso | Web | App |
| --- | --- | --- |
| 1 | Add: sync ALTCHA → purchase-intent → `x3c8d` | `purchase` / shop add (implementado núcleo) |
| 2 | Drawer `GET_SHOP_CART` con `items.expiresAt` | `myCartShop` **sin** expiresAt |
| 3 | Countdown `cart[0].expiresAt` en drawer | `cartExpiry.ts` existe; falta campo + UI timer |
| 4 | Update/remove qty | Mutations en `shop.ts` |
| 5 | Cola alta demanda | `cartReservationJob` poll (`jobPoll.ts`) — falta UX paridad |

**Requisitos → Punto 7:** GraphQL `expiresAt` + countdown + UX cola reserva. Confirmación al quitar ítem (transversal). Límites diarios → **P10.4**.

---

## Checkout Transfermóvil {#checkout-transfermovil}

| Paso | Web | App |
| --- | --- | --- |
| 1 | Checkout page: dirección + método | Modales / flujo en shop (parcial) |
| 2 | createOrder opaco `x3c8e` / client pay | `purchase.ts` + pay cifrado |
| 3 | Abrir TM / QR / pay-session | `openTransfermovil.ts`, transfermovil REST |
| 4 | Poll status | `transfermovil/status`, mutations poll |
| 5 | Pedido en listado | `OrdersScreen` |

**Estado app:** camino TM existe a nivel API; UX checkout/dirección a pulir en cuenta (**P9**) y detalle pedido (**P8** retomar pago).

Laberinto: en web; **no es foco** del plan app salvo que esté activo para el mismo buyer path.

---

## Pedidos list / detail / cancel / refund

| Paso | Web | App |
| --- | --- | --- |
| List | `/orders` + `myOrders` rico | `OrdersScreen` + selection degradable |
| Detail | `/orders/[id]` completo | **Gap → P8** `OrderDetailScreen` |
| Cancel | Dialog + `cancelOrder` | **Obligatorio P8.2** |
| Refund | eligibility + `requestOrderRefund` | **Obligatorio P8.2** |
| Resume TM | pay-session / open-app | Helpers en `orders.ts` — cablear en detalle |

---

## Cuenta (direcciones, password, avatar)

| Paso | Web | App |
| --- | --- | --- |
| Menú | top-bar | Tab **Más** (P2) + `AccountScreen` (**P9**) |
| Avatar | profile + upload-image | Long-press header hoy → mover a cuenta; `profile.ts` + `upload.ts` listos |
| Direcciones | `/addresses` CRUD | API en `shop.ts`; **UI completa P9.2** (obligatorio) |
| Password | `/cambiar-contrasena` | Mutation web lista; **UI P9.3** (obligatorio) |
| Logout | confirmación | P9.4 |
| Delete account | — | **Quitado P1** (sin CTA) |

---

## Announcements {#announcements}

| Paso | Web | App |
| --- | --- | --- |
| 1 | `site-announcement-gate` post-login | **Requisito P5.3** (no “luego / opcional”) |
| 2 | `GET /api/announcements/active` | Endpoint catalogado en `endpoints.ts` |
| 3 | Modal NEWS/WARNING/ALERT por prioridad | UI por hacer |
| 4 | `POST .../ack` (+ ack local web) | Por hacer |

---

## Notificaciones SSE / push

| Paso | Web / gateway | App |
| --- | --- | --- |
| SSE stream | push-gateway | `sseClient.ts` — **probar P10.2** |
| Ack | POST ack | |
| Bandeja | GraphQL notifications | Inbox mínimo P10 si menú web lo expone |
| Push remoto | **Propuesta** push-token | Flag off |

---

## Matriz gaps → puntos (paridad)

| Flujo | App hoy | Punto | Obligatoriedad |
| --- | --- | --- | --- |
| Auth gate shop | Hecho | 1.1–1.4 | Hecho |
| Captcha modal | Embebido | **1.5** | Obligatoria |
| Tabs + FAB | No | 2 | Obligatoria |
| Icono/fuentes/tema | Parcial | 3 | Obligatoria |
| i18n completo | Parcial | 4 | Obligatoria |
| Email / CI / announcements | Parcial / no | **5** | Obligatoria (temprano) |
| Filtros + infinite + featured | Parcial | 6 | Obligatoria |
| Cart expiresAt + cola UX | No / parcial | 7 | Obligatoria |
| Order detail + cancel/refund | No | 8 | Obligatoria |
| Cuenta completa | Mínimo | 9 | Obligatoria |
| Google + notifs + OTA + límites | Off / parcial | 10 | Obligatoria |
| Wishlist / cupones | N/A | Fuera de alcance | Web tampoco activo |

Matriz extendida: [09-matriz-paridad-web-app.md](../../../../../../informacion/2026/12/11/guias/v0.0.1/09-matriz-paridad-web-app.md).
