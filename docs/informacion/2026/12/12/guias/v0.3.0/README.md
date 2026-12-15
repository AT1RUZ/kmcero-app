# Guías v0.3.0 — FCM / Expo Push (background + killed)

Versión **activa** para notificaciones remotas con app en segundo plano o cerrada. No reabre C1–C22 ([v0.1.0](../../../11/guias/v0.1.0/README.md), archivado) ni el trabajo ops de captcha ([v0.2.0](../../../11/guias/v0.2.0/README.md)).

**Propósito:** implementar la PROPUESTA §7.5 (servidor) + completar el cliente APK (flag, handlers, **única** UI nueva: card de estado en Configuración) para que el SO entregue banners cuando SSE no está vivo.

**Repos:** APK (`kmcero-app`) + API (`tienda-virutal`: Next + Prisma + despacho; gateway SSE se mantiene).

Índice de versiones: [../README.md](../../../11/guias/README.md).

---

## Cómo usar

1. Lee [00-plan-implementacion.md](../../../../../../feature/2026/12/12/guias/v0.3.0/00-plan-implementacion.md) — orden servidor → app, commits por punto.
2. Servidor: [01-servidor-fcm-expo-push.md](01-servidor-fcm-expo-push.md).
3. APK: [02-apk-cliente-fcm.md](../../../../../../feature/2026/12/12/guias/v0.3.0/02-apk-cliente-fcm.md) (**no** rediseñar UI general).
4. Pruebas: [03-checklist-pruebas.md](03-checklist-pruebas.md).
5. Matriz canales: [04-matriz-sse-vs-fcm.md](04-matriz-sse-vs-fcm.md).
6. Config ops Expo + Firebase (+ env servidor): [05-config-expo-firebase.md](05-config-expo-firebase.md).
7. **Puesta en marcha E2E (TODO ops A→G):** [06-todo-ops-puesta-en-marcha.md](06-todo-ops-puesta-en-marcha.md) — Firebase, EAS, rebuild, deploy, flag, pruebas, troubleshooting.
8. **Auditoría de esta APK (2026-12-13):** [07-auditoria-apk.md](../../../13/guias/v0.3.0/07-auditoria-apk.md) — estado real, regresiones del merge, estado FCM en Actualizaciones y pendientes.

**Contexto previo (solo lectura):**

- Gap y causa: [v0.2.0/01-notificaciones-background.md](../v0.2.0/01-notificaciones-background.md)
- SSE vivo: [v0.1.0/10-push-gateway.md](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md)
- PROPUESTA origen: `tienda-virutal/docs/informacion/2026/12/06/app-oficial-expo/05-entornos-red-y-cambios-backend.md` §7.5

**Seguridad:** nunca pegues JWT, `EXPO_ACCESS_TOKEN`, service accounts Firebase ni pins en issues/commits/chat.

---

## Índice

| Doc | Contenido |
| --- | --- |
| [00-plan-implementacion.md](../../../../../../feature/2026/12/12/guias/v0.3.0/00-plan-implementacion.md) | Puntos/subpuntos delegables, commits, orden app vs server |
| [01-servidor-fcm-expo-push.md](01-servidor-fcm-expo-push.md) | Schema, POST/DELETE, despacho, secrets, Nginx, JWT/PoP |
| [02-apk-cliente-fcm.md](../../../../../../feature/2026/12/12/guias/v0.3.0/02-apk-cliente-fcm.md) | Token, handlers, flag env, card Configuración |
| [03-checklist-pruebas.md](03-checklist-pruebas.md) | Foreground / background / killed / sin GMS / VPN |
| [04-matriz-sse-vs-fcm.md](04-matriz-sse-vs-fcm.md) | SSE = inbox foreground; FCM/Expo = killed |
| [05-config-expo-firebase.md](05-config-expo-firebase.md) | Checklist Firebase Console, EAS, env vars, Expo dashboard, Cuba/VPN |
| [06-todo-ops-puesta-en-marcha.md](06-todo-ops-puesta-en-marcha.md) | **TODO ops E2E** — casillas A→G, copy-paste, deploy, smoke, troubleshooting |

---

## Relación con otras versiones

| Versión | Rol respecto a este tema |
| --- | --- |
| **v0.3.0** | **Activo** — plan FCM / Expo Push |
| **v0.2.0** | Ops captcha / AppBuild; doc gap background queda como diagnóstico |
| **v0.1.0** | Archivado — SSE gateway implementado; push remoto era PROPUESTA |
