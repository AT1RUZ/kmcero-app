# Checklist ejecutable por punto (v0.1.0)

[Índice](./README.md) · [Plan](./00-plan-implementacion.md) · [Flujos](./06-flujos-buyer.md) · [Matriz](./09-matriz-paridad-web-app.md)

Marca `[x]` al completar. Rama `dev-zurita`; commit por punto.

Baseline v0.0.1 (tabs, gates, captcha modal, catálogo base, expiry campo, pedidos, cuenta, SSE/OTA) se asume **ya en código** — este checklist cubre **C1–C22**.

---

## Punto 1 — Auth, captcha, carrito expiry, logout

- [ ] **C5** Error login/registro no-captcha → cierra modal + mensaje en form
- [ ] **C5** Error captcha → modal sigue abierto + regenera SVG
- [ ] **C19** Timer carrito debajo de la lista y encima del total
- [ ] **C21** Logout confirma y navega a `login`
- [ ] Commit 1

---

## Punto 2 — Hub «Más»

- [ ] **C4** Secciones = botones con iconos → pantallas hijas
- [ ] **C6** Telegram abre app/URL soporte
- [ ] **C6** Email soporte vía `mailto:`
- [ ] **C18** Placeholder «Comentarios al desarrollador»
- [ ] Commit 2

---

## Punto 3 — Notificaciones + gateway

- [ ] **C2** Campana arriba + badge unread (`9+`)
- [ ] **C3** Guía [10-push-gateway.md](./10-push-gateway.md) usable (stream/ack/health/JWT/since)
- [ ] Inbox mark-read / lista mínima
- [ ] SSE reconecta con `since` tras corte
- [ ] Commit 3

---

## Punto 4 — Tema + paleta

- [ ] **C10** Default system; selector System / Claro / Oscuro
- [ ] **C11** Tokens aplicados a **toda** la app
- [ ] **C22** Paleta alineada a oklch web (accent dorado, fondos, destructive…)
- [ ] StatusBar dinámico
- [ ] Commit 4

---

## Punto 5 — Tienda

- [ ] **C7** Search debajo de destacados
- [ ] **C8** Sort dropdown (`featured|price-low|price-high|newest`)
- [ ] **C8** Filtros: categorías, precio, marcas, ratings
- [ ] **C15** Primera página 7–10 ítems + infinite + skeleton
- [ ] Commit 5

---

## Punto 6 — Modal producto (C12)

- [ ] Galería / precio / stock / delivery / qty
- [ ] Add to cart (camino seguro existente)
- [ ] Reviews / lottery / límites si activos en web
- [ ] Paridad visual razonable con `Producto-Modal.tsx`
- [ ] Commit 6

---

## Punto 7 — Pedidos (C13)

- [ ] Listado 1:1 (`orders/page`): estado, TM, cancel, QR, ver detalle
- [ ] Detalle 1:1 (`orders/[id]`): ítems, totales, PINs, refund, cancel, print/share
- [ ] Commit 7

---

## Punto 8 — Direcciones + contactos

- [ ] **C1** Cargar y crear direcciones funciona
- [ ] **C14** UI dialog/listado alineada a web
- [ ] **C20** Código postal oculto/comentado en UI
- [ ] **C6/C14** Pantalla contactos Telegram + email
- [ ] Commit 8

---

## Punto 9 — Updates (C9)

- [ ] Muestra versión actual vs destino
- [ ] Progreso de descarga
- [ ] Pause / resume / retry (APK path) o documentación clara de límites OTA
- [ ] Commit 9

---

## Punto 10 — Loading / errores / i18n

- [ ] **C16** Errores claros (toast/inline + i18n)
- [ ] **C17** Skeletons/spinners en cargas lentas
- [ ] Paridad es/en de strings nuevos
- [ ] Commit 10

---

## Transversal (no regresar)

- [ ] Sin CTA eliminar cuenta
- [ ] Sin wishlist / cupones
- [ ] Confirmaciones en acciones irreversibles
- [ ] Attest / UA / PoP no debilitados
