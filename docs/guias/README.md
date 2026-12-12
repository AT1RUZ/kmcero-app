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
| **[v0.2.0](./v0.2.0/)** | **Activo** | Ops: captcha APK — causa primaria **AppBuild ACTIVE** (app-key t=4); EAS keys solo si phase=meta |
| [v0.1.0](./v0.1.0/) | Implementado / archivado | Plan de correcciones C1–C22 + API/GraphQL/Prisma/seguridad + push-gateway |
| [v0.0.1](./v0.0.1/) | Histórico | Snapshot del plan de paridad inicial (P1–P10 previos) |

### Cómo empezar (v0.2.0)

1. Abre [v0.2.0/README.md](./v0.2.0/README.md).
2. Sigue [v0.2.0/00-eas-captcha-apk.md](./v0.2.0/00-eas-captcha-apk.md).

### Referencia (v0.1.0, solo lectura)

1. [v0.1.0/README.md](./v0.1.0/README.md) — índice del plan C1–C22.
2. [v0.1.0/00-plan-implementacion.md](./v0.1.0/00-plan-implementacion.md) — plan cerrado.
3. [v0.1.0/08-checklist-puntos.md](./v0.1.0/08-checklist-puntos.md) — acceptance C1–C22.

---

## Rama y flujo Git

- **Rama de trabajo:** `dev-zurita`.
- Por cada punto del plan activo: implementar → **commit** → review humana → OK → merge a `main`.
- No inventar endpoints ni mutaciones que no existan en backend.
