# Guías v0.1.0 — correcciones C1–C22

Plan **implementado / archivado** de la app oficial KM CERO. Parte del snapshot [v0.0.1](../v0.0.1/README.md) (paridad inicial ya implementada en gran parte) y añade **22 correcciones** de UX/paridad + guía completa del push-gateway.

Ops captcha/EAS APK: ver la versión activa [v0.2.0](../v0.2.0/README.md).

Índice de versiones: [../README.md](../README.md).

---

## Filosofía: paridad total web → app

La app es **extensión de la página buyer**: mismos mecanismos y misma experiencia en todo lo que la web tiene **activo**.

- Primera clase: avisos sitio, CI, email verified, direcciones, password, Google Auth, carrito expiry/cola/límites, cancel/refund, notificaciones, human-pass/attest, captcha modal, tema system/light/dark con paleta web, etc.
- Fuera solo si web no lo activa: wishlist (resolvers comentados), cupones (no existen).

Detalle y orden: [00-plan-implementacion.md](../../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md).

---

## Cómo usar estos docs

1. Lee el [plan](../../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md) (puntos 1–10, mapa C1–C22, decisiones fijas).
2. Abre el doc técnico enlazado antes de implementar.
3. Marca progreso en el [checklist](08-checklist-puntos.md).
4. Consulta la [matriz de paridad](09-matriz-paridad-web-app.md) para gaps.
5. Trabaja solo en `dev-zurita`. **No hace falta el repo web** si estas guías están actualizadas.

---

## Índice

| Doc | Contenido |
| --- | --- |
| [00-plan-implementacion.md](../../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md) | Plan P1–P10, mapa C1–C22, decisiones |
| [01-arquitectura-y-stack.md](01-arquitectura-y-stack.md) | Stack web vs app, rutas ↔ screens |
| [02-api-rest.md](02-api-rest.md) | REST/SSE buyer (auth, announcements, media, checkout, client, notifs) |
| [03-graphql.md](03-graphql.md) | GraphQL buyer + opacas + `CartItem.expiresAt` |
| [04-schema-prisma.md](04-schema-prisma.md) | Modelos buyer-critical |
| [05-seguridad.md](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md) | JWT, PoP, attest, captcha modal, gates |
| [06-flujos-buyer.md](../../../../../../feature/2026/12/11/guias/v0.1.0/06-flujos-buyer.md) | Flujos E2E + correcciones UX |
| [07-i18n-theme-assets.md](../../../../../../feature/2026/12/11/guias/v0.1.0/07-i18n-theme-assets.md) | i18n, paleta oklch → tokens, theme system/light/dark |
| [08-checklist-puntos.md](08-checklist-puntos.md) | Acceptance criteria C1–C22 |
| [09-matriz-paridad-web-app.md](09-matriz-paridad-web-app.md) | Matriz actualizada |
| [10-push-gateway.md](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md) | Guía completa APK ↔ gateway (C3) |

---

## Rama y flujo Git

- **Rama:** `dev-zurita`.
- Por cada punto (P1…P10): implementar → **commit** → review humana → OK → merge a `main`.

### Baseline (heredado de v0.0.1)

Gran parte de la paridad inicial ya está en código (tabs, gates, captcha modal, catálogo base, carrito `expiresAt`, detalle pedidos, cuenta, SSE, OTA). **v0.1.0 no reabre ese trabajo**: corrige y eleva a 1:1 los gaps C1–C22.

---

## Convenciones

- Links relativos: `[texto](03-graphql.md#carrito)`.
- Paths app relativos a `kmcero-app`; web citados como `tienda-virutal/...` solo como evidencia de origen.
- Env: web `NEXT_PUBLIC_*` / secretos servidor; app `EXPO_PUBLIC_*` + EAS nativos.
