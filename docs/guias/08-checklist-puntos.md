# Checklist ejecutable por punto

[Índice](./README.md) · [Plan](./00-plan-implementacion.md) · [Flujos](./06-flujos-buyer.md)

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

Refs: [plan §1.5](./00-plan-implementacion.md#punto-15-captcha), [flujos captcha](./06-flujos-buyer.md#captcha-login--registro)

- [ ] Formulario login **sin** captcha embebido
- [ ] Formulario registro **sin** captcha embebido
- [ ] Al pulsar submit → modal/popup **grande** de verificación
- [ ] Captcha se carga al abrir el modal (no al montar la pantalla)
- [ ] Continuar en modal → auth; Cancelar cierra sin auth
- [ ] Fallo captcha → reload dentro del modal
- [ ] i18n del modal
- [ ] Teclado no tapa el input del captcha en el modal
- [ ] Turnstile: si backend lo exige en prod, token enviado; si no aplica, documentado con evidencia
- [ ] Recover puede seguir con captcha embebido (paridad web)
- [ ] Commit 1.5

---

## Punto 2 — Tabs + FAB + header

- [ ] Tabs Tienda | Pedidos | Más
- [ ] FAB carrito + badge → CartDrawer
- [ ] ShopHeader sin pedidos/logout/carrito
- [ ] Icono cuenta = avatar o User en círculo
- [ ] Commit 2

---

## Punto 3 — Icono, fuentes, tema

- [ ] Icono/splash/adaptive brand KM CERO
- [ ] Geist + Molgan (sin Exo en UI)
- [ ] Tema light/dark/system persistente + StatusBar
- [ ] Commit 3

---

## Punto 4 — i18n

- [ ] Sin hardcodes buyer relevantes
- [ ] Paridad es/en (`i18n.parity.test.ts`)
- [ ] Commit 4

---

## Punto 5 — Gates buyer (avisos, CI, email) — PRIMERA CLASE

Refs: [plan §5](./00-plan-implementacion.md#punto-5-gates), web `site-announcement-gate`, `buyer-identity-card-gate`, email banners

- [ ] `GET /api/announcements/active` post-login / boot autenticado
- [ ] Modal cola NEWS/WARNING/ALERT (prioridad)
- [ ] `POST /api/announcements/ack` al cerrar
- [ ] Gate CI bloqueante si buyer sin `identityCard` (`setBuyerIdentityCard`); salida solo logout
- [ ] Banner/gate email no verificado + resend
- [ ] Orden de gates coherente con web
- [ ] Commit 5

---

## Punto 6 — Catálogo

- [ ] Featured images OK
- [ ] Filtros marcas (seller.name) / ratings / precio
- [ ] Infinite scroll `hasNextPage` + offset
- [ ] Commit 6

---

## Punto 7 — Carrito expiry + cola + límites

- [ ] `items.expiresAt` en GraphQL + normalize
- [ ] Countdown en CartDrawer
- [ ] Refetch/limpieza al expirar
- [ ] UX cola `cartReservationJob` cuando aplique
- [ ] Límites diarios visibles cuando el producto los usa
- [ ] Confirmación al quitar ítem
- [ ] Commit 7

---

## Punto 8 — Pedido detalle

- [ ] OrderDetailScreen desde tab Pedidos
- [ ] Campos paridad web (estado, ítems, shipping, TM, PIN/QR, fechas)
- [ ] Cancel + motivo + confirmación
- [ ] Refund + eligibility
- [ ] Retomar pago TM
- [ ] Commit 8

---

## Punto 9 — Cuenta

- [ ] Perfil + avatar (upload)
- [ ] Direcciones CRUD + confirm borrar
- [ ] changePassword (+ cuenta solo-Google)
- [ ] Logout con confirmación + privacidad
- [ ] Sin eliminar cuenta
- [ ] Commit 9

---

## Punto 10 — Google, notifs, OTA, barrido paridad

- [ ] Google Auth usable (flags + IDs; sin TODO)
- [ ] SSE verificado; inbox mark-read si menú web lo tiene
- [ ] Buscar actualizaciones OTA en config
- [ ] Human-pass renew UX usable
- [ ] Barrido: mecanismos buyer web activos cubiertos
- [ ] Confirmaciones destructivas completas
- [ ] Sin wishlist/cupones
- [ ] Commit 10

---

## Transversal

- [ ] Sin secretos en commit
- [ ] Tests/typecheck relevantes
- [ ] No debilitar attest / UA / PoP
- [ ] Textos nuevos por i18n
- [ ] Review humana antes de merge a `main`

---

## Docs por punto

| Punto | Docs |
| --- | --- |
| 1 / 1.5 | [05](./05-seguridad.md), [06#captcha](./06-flujos-buyer.md#captcha-login--registro) |
| 2 | [01](./01-arquitectura-y-stack.md) |
| 3–4 | [07](./07-i18n-theme-assets.md) |
| 5 | [02#announcements](./02-api-rest.md#announcements), [06](./06-flujos-buyer.md) |
| 6 | [03](./03-graphql.md) |
| 7 | [03#carrito](./03-graphql.md#carrito), [04](./04-schema-prisma.md) |
| 8–9 | [03](./03-graphql.md), [02](./02-api-rest.md) |
| 10 | [02](./02-api-rest.md), [05](./05-seguridad.md) |
