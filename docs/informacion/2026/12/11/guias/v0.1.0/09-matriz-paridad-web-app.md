# Matriz de paridad web ↔ app (buyer) — v0.1.0

[Índice](README.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md) · [Flujos](../../../../../../feature/2026/12/11/guias/v0.1.0/06-flujos-buyer.md) · [Checklist](08-checklist-puntos.md)

Filosofía: la app es **extensión de la página**. Todo lo **activo en web** es **obligatorio**. Fuera de alcance solo lo que la web tampoco tiene activo.

Leyenda estado app (post-baseline v0.0.1): **OK** · **Parcial** · **Gap** · **N/A**.

---

## Auth y seguridad humana

| Mecanismo | Web (activo) | App (baseline) | Target v0.1.0 |
| --- | --- | --- | --- |
| Login email/password | Sí | OK | — |
| Captcha SVG en **modal** post-CTA | Sí | OK (`CaptchaVerifyModal`) | — |
| Cerrar modal en error no-captcha + feedback form | Sí (`onError`) | Gap / Parcial | **C5 → P1** |
| Turnstile en modal | Condicional web | N/A (SVG+attest) | No inventar |
| Registro + registration-status | Sí | OK / Parcial | Mantener |
| Google Auth | Sí | Parcial (flag) | Mantener flags |
| Human-pass `x-cs` + renew | Sí | OK / Parcial UX | Mantener |
| Attest / PoP / UA | Sí | OK | No debilitar |
| Auth gate catálogo | `PUBLIC_SHOP` off | OK | — |
| Logout → login | Sí | Gap si queda en shop | **C21 → P1** |

---

## Gates post-sesión

| Mecanismo | Web | App | Punto |
| --- | --- | --- | --- |
| Email no verificado | Banner + checks | OK (`BuyerSessionGates`) | Mantener |
| Gate CI | Modal bloqueante | OK | Mantener |
| Avisos sitio | Gate + ack | OK | Mantener |

---

## Tienda y carrito

| Mecanismo | Web | App | Target |
| --- | --- | --- | --- |
| Destacados + media | Sí | OK | — |
| Search bajo destacados | Sí (`shopSection`) | Gap layout | **C7 → P5** |
| Sort dropdown | Select web | Gap si cycle-tap | **C8 → P5** |
| Filtros cat/precio/marcas/ratings | Sí | Parcial | **C8 → P5** |
| Primera página 7–10 + infinite + skeleton | Sí / skeleton | Parcial (limit distinto) | **C15 → P5** |
| Product modal 1:1 | `Producto-Modal.tsx` | Parcial | **C12 → P6** |
| Add to cart + ALTCHA / PI | Sí | OK núcleo | Mantener |
| `CartItem.expiresAt` + countdown | Sí (timer sobre total) | Campo OK; UI posición Gap | **C19 → P1** |
| Cola `cartReservationJob` | Sí | OK / Parcial | Mantener |
| Límites diarios | Backend | OK UX parcial | Mantener |

---

## Pedidos y pagos

| Mecanismo | Web | App | Target |
| --- | --- | --- | --- |
| Listado 1:1 | `orders/page.tsx` | Parcial | **C13 → P7** |
| Detalle 1:1 (print/PDF, PIN, refund…) | `orders/[id]` | Parcial | **C13 → P7** |
| Cancel + refund | Sí | OK API/UI base | Elevar paridad visual |
| Checkout TM | Sí | OK / Parcial | Mantener |

---

## Cuenta, direcciones, contactos

| Mecanismo | Web | App | Target |
| --- | --- | --- | --- |
| Hub Más con iconos → pantallas | Menú top-bar | Parcial lista | **C4 → P2** |
| Perfil / avatar / password | Sí | OK | Mantener |
| Direcciones CRUD fiable | Sí | `AddressInput` prod + normalize | **C1 → P8** |
| UI dialog direcciones 1:1 | `contact-address-dialog` | `AddressFormModal` + listado hub | **C14 → P8** |
| Zip sin UI | Web puede enviar vacío | Oculto; default en cliente | **C20 → P8** |
| Contactos Telegram + email | ban-contact / telegram-support | `ContactsScreen` + mailto | **C6 → P2/P8** |
| Comentarios desarrollador | — | Gap | **C18 → P2** placeholder |
| Eliminar cuenta | No | Sin CTA | Mantener |

---

## Notificaciones, tema, updates

| Mecanismo | Web / infra | App | Target |
| --- | --- | --- | --- |
| Campana + badge unread | Top-bar | Gap posición/badge | **C2 → P3** |
| SSE gateway | push-gateway | Cliente existe | **C3 → doc 10** + QA |
| Inbox GraphQL | Sí | Parcial | **P3.3** |
| Tema system/light/dark global | `next-themes` + oklch | Parcial (tokens no 1:1; no toda la app) | **C10/C11/C22 → P4** |
| Updates info + downloader pause/resume/retry | — | OTA botón; APK incompleto | **C9 → P9** |
| Loading / errores claros | PageLoader / toasts | Parcial | **C16/C17 → P10** |

---

## Fuera de alcance

| Ítem | Evidencia | App |
| --- | --- | --- |
| Wishlist buyer | Resolvers comentados | **No implementar** |
| Cupones | Sin API buyer | **No inventar** |
| PROPUESTA refresh / app/version / push-token | No garantizados | Fail-open |

---

## Resumen ejecutivo v0.1.0

1. Baseline v0.0.1 cubrió el núcleo de paridad.
2. Este plan cierra **gaps de producto** C1–C22 (UX 1:1 modal/pedidos/dirs, tema marca, shop polish, notifs badge, captcha error path, logout, updates).
3. Únicas exclusiones: wishlist off + cupones inexistentes.
