# Guías v0.0.1 — snapshot histórico

> **Archivo histórico.** El plan activo es [v0.1.0](../v0.1.0/README.md) (correcciones C1–C22). Índice de versiones: [../README.md](../README.md).

Documentación en español del plan de paridad inicial. Extraído del código vivo de:

| Repo | Rama | Rol |
| --- | --- | --- |
| `kmcero-app` (este repo) | `dev-zurita` | Código de producto a modificar |
| `tienda-virutal` | `dev-zurita` | Fuente de verdad de API/flujos (solo lectura) |

Si algo no está en el código citado → **no encontrado**, **propuesta** o **gap**.

---

## Principio: paridad total web → app

La app es **extensión de la página buyer**: mismos mecanismos y misma experiencia en todo lo que la web tiene **activo**. No es una copia barata ni un subconjunto “opcional”.

- Primera clase: avisos sitio, CI, email verified, direcciones, password, Google Auth, carrito expiry/cola/límites, cancel/refund, notificaciones, human-pass/attest buyer, captcha modal login/registro, etc.
- Fuera solo si web no lo activa: wishlist (resolvers comentados), cupones (no existen).

Detalle y orden de puntos: [00-plan-implementacion.md](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md).

---

## Cómo usar estos docs

1. Lee el [plan](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md) (incl. **Punto 1.5 captcha modal** y **Punto 5 gates**).
2. Abre el doc técnico enlazado antes de implementar.
3. Marca progreso en el [checklist](08-checklist-puntos.md).
4. Trabaja solo en `dev-zurita`.

---

## Índice

| Doc | Contenido |
| --- | --- |
| [00-plan-implementacion.md](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md) | Plan P1 + **1.5** + P2–10, paridad, decisiones |
| [01-arquitectura-y-stack.md](01-arquitectura-y-stack.md) | Stack web vs app, rutas ↔ screens |
| [02-api-rest.md](02-api-rest.md) | REST/SSE buyer |
| [03-graphql.md](03-graphql.md) | GraphQL buyer + opacas |
| [04-schema-prisma.md](04-schema-prisma.md) | Modelos buyer-critical |
| [05-seguridad.md](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md) | JWT, PoP, attest, captcha, gates |
| [06-flujos-buyer.md](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md) | Flujos E2E + **captcha web/app/target** + gaps |
| [07-i18n-theme-assets.md](../../../../../../feature/2026/12/11/guias/v0.0.1/07-i18n-theme-assets.md) | i18n, tema, fuentes, assets |
| [08-checklist-puntos.md](08-checklist-puntos.md) | Acceptance criteria (reordenado) |

---

## Rama y flujo Git

- **Rama:** `dev-zurita`.
- Por cada punto (y por **1.5**): implementar → **commit** → review humana → OK → merge a `main`.

### Estado al actualizar estas guías

| Punto | Estado | Evidencia |
| --- | --- | --- |
| **1** Acceso, limpieza, teclado | **Hecho** | `d5bbdb5` |
| **1.5** Captcha modal login/registro | **Pendiente** | Solo documentado; no reimplementar P1 core ahora |
| **5** Gates buyer (email/CI/avisos) | **Hecho en código** (sin commit) | `BuyerSessionGates` + API announcements/CI |
| **6** Catálogo (featured/filtros/infinite) | **Hecho en código** (sin commit) | MediaImage featured + sheet filtros + `useInfiniteQuery` |
| **9** Cuenta (perfil/dirs/password) | **Hecho en código** (sin commit) | `AccountScreen` + `profile.changePassword` |
| **10** Google, notifs, OTA, barrido | **Hecho en código** (sin commit) | Flag Google + inbox + OTA; frontera P9 en AccountScreen |
| **2–4, 7–8** | Pendientes / otros agentes | Ver plan / checklist |

---

## Convenciones

- Links relativos: `[texto](03-graphql.md#carrito)`.
- Paths app relativos a `kmcero-app`; web citados como `tienda-virutal/...` para referencia.
- Env: web `NEXT_PUBLIC_*` / secretos servidor; app `EXPO_PUBLIC_*` + EAS nativos.
