# Matriz de paridad web ↔ app (buyer)

[Índice](README.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md) · [Flujos](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md) · [Checklist](08-checklist-puntos.md)

Filosofía: la app es **extensión de la página** — misma experiencia buyer. Todo lo **activo en web** es **obligatorio** en el plan. Fuera de alcance solo lo que la web tampoco tiene activo.

Leyenda estado app: **OK** (paridad usable) · **Parcial** · **Gap** · **N/A** (fuera de alcance).

---

## Auth y seguridad humana

| Mecanismo | Web (activo) | App hoy | Target / punto |
| --- | --- | --- | --- |
| Login email/password | Sí | OK | — |
| Captcha SVG post-CTA en **modal** | Sí (`Dialog` en login/registro) | Gap: embebido en form | **P1.5** |
| Turnstile en modal auth | Condicional (si cliente configurado) | N/A app SVG+attest | No inventar salvo exigencia backend app |
| Registro + registration-status | Sí | Parcial | Completar UX con P1.5 |
| Google Auth | Sí | Parcial (flag off + TODO) | **P10.1** obligatorio |
| Human-pass `x-cs` + renew | Sí | Parcial (API; UX renew) | **P10.5** |
| Device pass / attest / PoP | Sí (app oficial) | OK núcleo | No debilitar |
| Auth gate catálogo | `PUBLIC_SHOP` off | OK (`d5bbdb5`) | P1.1 |

---

## Gates post-sesión (obligatorios)

| Mecanismo | Web | App hoy | Punto |
| --- | --- | --- | --- |
| Banner / bloqueo email no verificado | `email-verification-banner` + checks compra | Parcial (queries gated; UX incompleta) | **P5.1** |
| Gate carnet (`setBuyerIdentityCard`) | `buyer-identity-card-gate` modal bloqueante | Gap (sin UI CI) | **P5.2** |
| Avisos sitio active + ack | `site-announcement-gate` | Gap (endpoints catalogados, sin UI) | **P5.3** — **no opcional** |

---

## Tienda y carrito

| Mecanismo | Web | App hoy | Punto |
| --- | --- | --- | --- |
| Catálogo + filtros + featured | Sí | Parcial | **P6** |
| Infinite scroll / paginado | Sí | Gap (offset fijo) | **P6.3** |
| Add to cart + ALTCHA / purchase-intent | Sí | Parcial / OK núcleo | Mantener |
| `CartItem.expiresAt` + countdown | Sí | Gap | **P7.1–7.2** |
| Cola `cartReservationJob` | Sí | Parcial (poll API) | **P7.3** |
| Límites diarios / identity abuse | Backend activo | Gap UX errores | **P10.4** |

---

## Pedidos y pagos

| Mecanismo | Web | App hoy | Punto |
| --- | --- | --- | --- |
| Listado pedidos | Sí | Parcial | P8 listado ya; detalle **P8.1** |
| Detalle completo | Sí | Gap | **P8.1** |
| Cancel + refund | Sí | Gap | **P8.2** obligatorio |
| Checkout Transfermóvil | Sí | Parcial | P8 retomar + checkout existente |

---

## Cuenta

| Mecanismo | Web | App hoy | Punto |
| --- | --- | --- | --- |
| Perfil / avatar | Sí | Parcial | **P9.1** |
| Direcciones CRUD | Sí | API sí / UI gap | **P9.2** obligatorio |
| Cambiar contraseña | Sí | Gap UI | **P9.3** obligatorio |
| Logout + legales | Sí | Parcial | **P9.4** |
| Eliminar cuenta | No (app sin CTA) | Quitado P1 | Mantener sin CTA |

---

## Notificaciones y config

| Mecanismo | Web / infra | App hoy | Punto |
| --- | --- | --- | --- |
| SSE notificaciones | push-gateway | Código; falta QA | **P10.2** |
| Inbox notificaciones | Si menú web lo expone | Gap | **P10.2** |
| Tema / OTA “Buscar updates” | Web tema; app OTA ON_LOAD | Parcial | **P10.3** (+ P3 tema) |

---

## Fuera de alcance (web tampoco activo)

| Ítem | Evidencia | App |
| --- | --- | --- |
| Wishlist buyer | Resolvers comentados en `lib/graphql/schema/resolvers/index.ts` | **No implementar** |
| Cupones | Sin API/modelo buyer usable | **No inventar** |
| Endpoints PROPUESTA (`auth/refresh`, `app/version`, push-token register) | No garantizados en prod | Fail-open; no asumir |

---

## Resumen ejecutivo

1. **Captcha:** web = modal tras CTA; app = embebido → **P1.5**.
2. **Gates:** email + CI + announcements = **P5 temprano**, no “P9 luego”.
3. **Paridad total:** P6–P10 elevan catálogo, carrito, pedidos, cuenta, Google/notifs/límites a requisitos.
4. **Únicas exclusiones:** wishlist off + cupones inexistentes.
