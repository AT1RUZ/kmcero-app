# Checklist ejecutable por punto

[Índice](README.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md) · [Flujos](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md)

Marca `[x]` al completar. Criterios alineados al plan de **paridad total**. Rama `dev-zurita`; commit por punto (y por 1.5).

---

## Punto 1 — Acceso, limpieza, teclado

**Estado: HECHO** (`d5bbdb5`) — no reabrir salvo regresión.

- [x] Boot anónimo → `login` si gate activo
- [x] Post-login → `shop`
- [x] Sin CTA eliminar cuenta
- [x] Sin copy DEV visible al usuario
- [x] KeyboardAvoiding en auth/formularios
- [x] Commit 1

---

## Punto 1.5 — Captcha modal (login / registro)

**Estado: HECHO en código** (sin commit — review humana). Refs: [plan §1.5](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md#punto-15-captcha), [flujos captcha](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md#captcha-login--registro)

- [x] Formulario login **sin** captcha embebido
- [x] Formulario registro **sin** captcha embebido
- [x] Al pulsar submit → modal/popup **grande** de verificación (`CaptchaVerifyModal`)
- [x] Captcha se carga al abrir el modal (no al montar la pantalla)
- [x] Continuar en modal → auth; Cancelar cierra sin auth
- [x] Fallo captcha → reload dentro del modal
- [x] i18n del modal
- [x] Teclado no tapa el input del captcha en el modal (`KeyboardAvoidingView`)
- [x] Turnstile: no aplica al cliente app (SVG + attest/PoP); documentado en `CaptchaVerifyModal` / [05](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md)
- [x] Recover puede seguir con captcha embebido (paridad web)
- [ ] Commit 1.5

---

## Punto 2 — Tabs + FAB + header

**Estado: HECHO en código** (sin commit — review humana). Shell: `BuyerTabShell` en `App.tsx` (sesión autenticada).

- [x] Tabs Tienda | Pedidos | Más
- [x] FAB carrito + badge → CartDrawer
- [x] ShopHeader sin pedidos/logout/carrito
- [x] Icono cuenta = avatar o User en círculo (`AccountTabIcon`)
- [ ] Commit 2

---

## Punto 3 — Icono, fuentes, tema

**Estado: HECHO en código** (sin commit — review humana).

- [x] Icono/splash/adaptive brand KM CERO
- [x] Geist + Molgan (sin Exo en UI)
- [x] Tema light/dark/system persistente + StatusBar
- [ ] Commit 3

---

## Punto 4 — i18n

**Estado: HECHO en código** (sin commit — review humana). Paridad verificada por `i18n.parity.test.ts` (es/en mismas claves).

- [x] Sin hardcodes buyer relevantes (copy UI vía `t()`; marca «KM CERO» intencional)
- [x] Paridad es/en (`i18n.parity.test.ts`)
- [ ] Commit 4

---

## Punto 5 — Gates buyer (avisos, CI, email) — PRIMERA CLASE

Refs: [plan §5](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md#punto-5-gates), web `site-announcement-gate`, `buyer-identity-card-gate`, email banners

- [x] `GET /api/announcements/active` post-login / boot autenticado
- [x] Modal cola NEWS/WARNING/ALERT (prioridad)
- [x] `POST /api/announcements/ack` al cerrar
- [x] Gate CI bloqueante si buyer sin `identityCard` (`setBuyerIdentityCard`); salida solo logout
- [x] Banner/gate email no verificado + resend
- [x] Orden de gates coherente con web
- [ ] Commit 5 (pendiente review humana)

---

## Punto 6 — Catálogo

- [x] Featured images OK
- [x] Filtros marcas (seller.name) / ratings / precio
- [x] Infinite scroll `hasNextPage` + offset
- [ ] Commit 6

---

## Punto 7 — Carrito expiry + cola + límites

- [x] `items.expiresAt` en GraphQL + normalize
- [x] Countdown en CartDrawer
- [x] Refetch/limpieza al expirar
- [x] UX cola `cartReservationJob` cuando aplique
- [x] Límites diarios visibles cuando el producto los usa
- [x] Confirmación al quitar ítem
- [ ] Commit 7

---

## Punto 8 — Pedido detalle

- [x] OrderDetailScreen desde tab Pedidos
- [x] Campos paridad web (estado, ítems, shipping, TM, PIN/QR, fechas)
- [x] Cancel + motivo + confirmación
- [x] Refund + eligibility
- [x] Retomar pago TM
- [ ] Commit 8

---

## Punto 9 — Cuenta

**Estado: HECHO en código** (sin commit — review humana). Merge con P10 verificado: misma `AccountScreen` sin marcadores de conflicto; bloques P9 + sección Config (P10) coexisten.

- [x] Perfil + avatar (upload)
- [x] Direcciones CRUD + confirm borrar
- [x] changePassword (+ cuenta solo-Google)
- [x] Logout con confirmación + privacidad
- [x] Sin eliminar cuenta
- [ ] Commit 9

**Ownership P9 vs P10:** P9 posee perfil/avatar, direcciones, `changePassword`, logout + privacidad, `src/api/profile.ts` (+ test), claves i18n `account_*` / password de cuenta. P10 posee bloque Configuración (inbox/versión/OTA/tema), Google Auth flags/IDs (`googleOAuth.ts`), SSE, human-pass renew. `isOAuthOnly` solo condiciona el mensaje de contraseña.

---

## Punto 10 — Google, notifs, OTA, barrido paridad

**Estado: HECHO en código** (sin commit — review humana). Ownership P10.

**Frontera P9:** misma `AccountScreen` — P9 = perfil/avatar, direcciones, password, logout/privacidad; P10 = bloque «Configuración» (inbox, versión, OTA, tema). No reescribir el otro ownership.

- [x] Google Auth usable (flags + IDs; sin TODO) — opt-in `EXPO_PUBLIC_ENABLE_GOOGLE_AUTH` + Client IDs
- [x] SSE verificado (cliente + tests reconnect); inbox `myNotifications` / mark-read / delete en Más
- [x] Buscar actualizaciones OTA en config (`expo-updates` + botón en cuenta)
- [x] Human-pass renew UX usable (modal + KeyboardAvoiding; silent flag opcional)
- [x] Barrido: mecanismos buyer web activos cubiertos (límites diarios ya en P7; sin wishlist/cupones)
- [x] Confirmaciones destructivas: carrito, cancel/refund, logout, borrar dirección (P9), borrar notif (P10)
- [x] Sin wishlist/cupones
- [ ] Commit 10

---

## Transversal

- [ ] Sin secretos en commit
- [x] Tests/typecheck relevantes (`tsc --noEmit` OK; Jest `--ci` 42 suites / 238 tests OK — post merge P9+P10)
- [ ] No debilitar attest / UA / PoP
- [x] Textos nuevos por i18n (paridad es/en)
- [ ] Review humana antes de merge a `main`
- [ ] Commits por punto (1.5–10) pendientes en `dev-zurita`

---

## Docs por punto

| Punto | Docs |
| --- | --- |
| 1 / 1.5 | [05](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md), [06#captcha](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md#captcha-login--registro) |
| 2 | [01](01-arquitectura-y-stack.md) |
| 3–4 | [07](../../../../../../feature/2026/12/11/guias/v0.0.1/07-i18n-theme-assets.md) |
| 5 | [02#announcements](02-api-rest.md#announcements), [06](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md) |
| 6 | [03](03-graphql.md) |
| 7 | [03#carrito](03-graphql.md#carrito), [04](04-schema-prisma.md) |
| 8–9 | [03](03-graphql.md), [02](02-api-rest.md) |
| 10 | [02](02-api-rest.md), [05](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md) |
