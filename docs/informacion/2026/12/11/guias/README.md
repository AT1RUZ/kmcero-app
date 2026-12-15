# Guías de implementación — KM CERO app

Documentación en español para implementar paridad buyer **sin acceso al repo web**. Extraído del código vivo de:

| Repo | Rama | Rol |
| --- | --- | --- |
| `kmcero-app` (este repo) | `dev-zurita` | Código de producto a modificar |
| `tienda-virutal` | `dev-zurita` | Fuente de verdad de API/flujos (solo lectura al redactar guías) |

Si algo no está en el código citado → **no encontrado**, **propuesta** o **gap**.

---

## Versiones

| Versión | Estado | Descripción |
| --- | --- | --- |
| **[v0.3.0](../../12/guias/v0.3.0/README.md)** | **Activo** | FCM / Expo Push: notificaciones en background/killed (APK + servidor §7.5) |
| [v0.2.0](v0.2.0/README.md) | Ops / captcha | AppBuild ACTIVE (app-key t=4); EAS keys solo si phase=meta; gap background queda como diagnóstico |
| [v0.1.0](v0.1.0/README.md) | Implementado / archivado | Plan C1–C22 + API/GraphQL/Prisma/seguridad + push-gateway SSE |
| [v0.0.1](v0.0.1/README.md) | Histórico | Snapshot del plan de paridad inicial (P1–P10 previos) |

### Cómo empezar (v0.3.0 — activo)

1. Abre [v0.3.0/README.md](../../12/guias/v0.3.0/README.md).
2. Sigue [v0.3.0/00-plan-implementacion.md](../../../../../feature/2026/12/12/guias/v0.3.0/00-plan-implementacion.md) (servidor antes de flag prod en APK).
3. Detalle API: [01-servidor-fcm-expo-push.md](../../12/guias/v0.3.0/01-servidor-fcm-expo-push.md) · APK: [02-apk-cliente-fcm.md](../../../../../feature/2026/12/12/guias/v0.3.0/02-apk-cliente-fcm.md).
4. **Ops puesta en marcha E2E:** [06-todo-ops-puesta-en-marcha.md](../../12/guias/v0.3.0/06-todo-ops-puesta-en-marcha.md) (Firebase → EAS → rebuild → deploy → flag → pruebas). Config resumida: [05-config-expo-firebase.md](../../12/guias/v0.3.0/05-config-expo-firebase.md).

### Ops (v0.2.0 — captcha / AppBuild)

1. [v0.2.0/README.md](v0.2.0/README.md).
2. [v0.2.0/00-eas-captcha-apk.md](../../../../../seguridad/2026/12/11/guias/v0.2.0/00-eas-captcha-apk.md).

### Referencia (v0.1.0, archivado)

1. [v0.1.0/README.md](v0.1.0/README.md) — índice del plan C1–C22.
2. [v0.1.0/00-plan-implementacion.md](../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md) — plan cerrado.
3. [v0.1.0/10-push-gateway.md](../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md) — SSE (sigue vigente como canal foreground).

---

## Rama y flujo Git

- **Rama de trabajo:** `dev-zurita`.
- Por cada punto del plan activo: implementar → **commit** → review humana → OK → merge a `main`.
- No inventar endpoints ni mutaciones que no existan en backend (salvo lo marcado **PROPUESTA** en el plan activo).
