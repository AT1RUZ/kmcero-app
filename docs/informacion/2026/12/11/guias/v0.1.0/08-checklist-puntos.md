# Checklist ejecutable por punto (v0.1.0)

[Índice](README.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md) · [Flujos](../../../../../../feature/2026/12/11/guias/v0.1.0/06-flujos-buyer.md) · [Matriz](09-matriz-paridad-web-app.md)

Marca `[x]` al completar. Rama `dev-zurita`; commit por punto.

Baseline v0.0.1 (tabs, gates, captcha modal, catálogo base, expiry campo, pedidos, cuenta, SSE/OTA) se asume **ya en código** — este checklist cubre **C1–C22**.

---

## Punto 1 — Auth, captcha, carrito expiry, logout

- [x] **C5** Error login/registro no-captcha → cierra modal + mensaje en form
- [x] **C5** Error captcha → modal sigue abierto + regenera SVG
- [x] **C19** Timer carrito debajo de la lista y encima del total
- [x] **C21** Logout confirma y navega a `login`
- [ ] Commit 1

---

## Punto 2 — Hub «Más»

- [x] **C4** Secciones = botones con iconos → pantallas hijas
- [x] **C6** Telegram abre app/URL soporte
- [x] **C6** Email soporte vía `mailto:`
- [x] **C18** Placeholder «Comentarios al desarrollador»
- [ ] Commit 2

---

## Punto 3 — Notificaciones + gateway

- [x] **C2** Campana arriba + badge unread (`9+`)
- [x] **C3** Guía [10-push-gateway.md](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md) usable (stream/ack/health/JWT/since)
- [x] Inbox mark-read / lista mínima
- [x] SSE reconecta con `since` tras corte
- [ ] Commit 3

---

## Punto 4 — Tema + paleta

- [x] **C10** Default system; selector System / Claro / Oscuro
- [ ] **C11** Tokens aplicados a **toda** la app
- [x] **C22** Paleta alineada a oklch web (accent dorado, fondos, destructive…)
- [x] StatusBar dinámico
- [ ] Commit 4

---

## Punto 5 — Tienda

- [x] **C7** Search debajo de destacados
- [x] **C8** Sort dropdown (`featured|price-low|price-high|newest`)
- [x] **C8** Filtros: categorías, precio, marcas, ratings
- [x] **C15** Primera página 7–10 ítems + infinite + skeleton
- [ ] Commit 5

---

## Punto 6 — Modal producto (C12)

- [x] Galería / precio / stock / delivery / qty
- [x] Add to cart (camino seguro existente)
- [ ] Reviews / lottery / límites si activos en web
- [x] Paridad visual razonable con `Producto-Modal.tsx`
- [ ] Commit 6

---

## Punto 7 — Pedidos (C13)

- [x] Listado 1:1 (`orders/page`): estado, TM, cancel, QR, ver detalle
- [x] Detalle 1:1 (`orders/[id]`): ítems, totales, PINs, refund, cancel, print/share
- [ ] Commit 7

---

## Punto 8 — Direcciones + contactos

- [x] **C1** Cargar y crear direcciones funciona
- [ ] **C14** UI dialog/listado alineada a web
- [x] **C20** Código postal oculto/comentado en UI
- [x] **C6/C14** Pantalla contactos Telegram + email
- [ ] Commit 8

---

## Punto 9 — Updates (C9)

- [x] Muestra versión actual vs destino
- [ ] Progreso de descarga
- [x] Pause / resume / retry (APK path) o documentación clara de límites OTA
- [ ] Commit 9

---

## Punto 10 — Loading / errores / i18n

- [x] **C16** Errores claros (toast/inline + i18n)
- [x] **C17** Skeletons/spinners en cargas lentas
- [x] Paridad es/en de strings nuevos
- [ ] Commit 10

---

## Transversal (no regresar)

- [x] Sin CTA eliminar cuenta
- [x] Sin wishlist / cupones
- [x] Confirmaciones en acciones irreversibles
- [x] Attest / UA / PoP no debilitados
