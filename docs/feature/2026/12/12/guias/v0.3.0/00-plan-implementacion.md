# Plan de implementación v0.3.0 — FCM / Expo Push

> **For agentic workers:** ejecutar punto a punto con review humana entre commits. Pasos con checkbox (`- [ ]`). Distinguir **EXISTENTE** vs **PROPUESTA**.

**Goal:** Entregar notificaciones del SO con la app en background/killed vía Expo Push (→ FCM/APNs), sin romper el canal SSE actual ni rediseñar la UI de la APK.

**Architecture:** Next.js registra tokens (`DevicePushToken`) y, tras `dispatchNotification`, envía push remoto de forma asíncrona. `cupet-push-gateway` sigue siendo **solo SSE**. La APK ya tiene cliente fail-soft; se habilita el flag, se endurece el registro y se añade **una** card en Configuración con el estado de registro.

**Tech Stack:** Prisma/Postgres, Next App Router, Expo Push API (`exp.host`), opcional Firebase Admin (FCM nativo), `expo-notifications`, JWT buyer + device-pass/PoP.

## Global Constraints

- **NO** redesigned UI general de la APK (otro dev).
- **ÚNICO** cambio UI app: card en **Configuración** (`AccountSettingsPanel`) — estado registrado vía FCM / Expo Push → FCM.
- Plan **APK + servidor** (API Next + secrets; gateway SSE intacto salvo Nginx carve-out).
- VPN/Cuba: documentar límite de red hacia Google/Expo; **no** es requisito de código.
- No inventar paths distintos a §7.5: `POST`/`DELETE /api/notifications/push-token`.
- Commits frecuentes por punto; secretos solo en env de servidor / EAS secrets (nunca en docs).

---

## Estado verificado (código vivo)

**Revisión 2026-12-13:** el estado histórico de esta tabla quedó desactualizado.
Consultar [07-auditoria-apk.md](../../../../../../informacion/2026/12/13/guias/v0.3.0/07-auditoria-apk.md) para el resultado contrastado
con esta APK, sus pendientes y los puntos externos que no se pueden confirmar aquí.

| Pieza | Estado | Dónde |
| --- | --- | --- |
| SSE stream + ack + locales foreground | **EXISTENTE** | `services/push-gateway`, `sseClient.ts`, `AuthContext` |
| `dispatchNotification` → Postgres + Redis | **EXISTENTE** | `tienda-virutal/lib/notifications/dispatch.ts` |
| Modelo `DevicePushToken` | **PROPUESTA** — no está en `prisma/schema.prisma` | Solo `Notification` |
| `POST`/`DELETE /api/notifications/push-token` | **PROPUESTA** — no hay `app/api/notifications/**` en Next | Paths tipados en app `endpoints.ts` |
| Envío a `exp.host` / Firebase Admin | **PROPUESTA** — no encontrado | — |
| `lib/notifications/push-events.ts` (citado en §7.5) | **NO EXISTE** | Usar / extender `dispatch.ts` |
| Cliente `registerLocalPushToken` + flag | **EXISTENTE** (fail-soft) | `pushRegistration.ts` |
| Logout llama `unregisterPushTokenOnBackend` | **EXISTENTE** | `AuthContext` |
| Handlers tap / cold-start | **EXISTENTE** | `attachPushHandlers`, `notificationRoute.ts` |
| Card Configuración estado FCM | **PROPUESTA** (único UI) | `AccountSettingsPanel.tsx` |
| Nginx `/api/notifications/` → gateway | **EXISTENTE** (conflicto) | Hay que exceptuar `push-token` → Next |

---

## Orden de trabajo (app vs server)

```text
S1 schema + migración
  → S2 POST/DELETE + Nginx carve-out
    → S3 despacho Expo Push tras dispatchNotification
      → S4 secrets / ops smoke
        → A1 flag + body installationId (si falta) + tests
          → A2 card Settings (único UI)
            → A3 checklist device (03)
```

**Regla:** no activar `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` en builds de producción hasta que S2 responda 2xx en staging. El cliente ya tolera 404.

---

## Puntos delegables

### P1 — Servidor: schema `DevicePushToken` (S1)

**Repo:** `tienda-virutal`  
**Doc detalle:** [01-servidor-fcm-expo-push.md](../../../../../../informacion/2026/12/12/guias/v0.3.0/01-servidor-fcm-expo-push.md#s1)

- [ ] **P1.1** Añadir enum/modelo Prisma según §7.5 (`provider` EXPO|FCM|APNS, unique razonable user+installation+provider o pushToken).
- [ ] **P1.2** Migración + relación `User` si el estilo del schema lo pide.
- [ ] **P1.3** Commit: `feat(notif): add DevicePushToken schema for Expo/FCM`

**Acceptance:** `prisma migrate` aplica; modelo visible en client generado. Sin endpoints aún.

---

### P2 — Servidor: registro token (S2)

**Repo:** `tienda-virutal` (+ Nginx)  
**Doc detalle:** [01](../../../../../../informacion/2026/12/12/guias/v0.3.0/01-servidor-fcm-expo-push.md#s2)

- [ ] **P2.1** `app/api/notifications/push-token/route.ts` — `POST` upsert, `DELETE` soft/hard deactivate. Auth: Bearer JWT buyer + PoP/`x-dp` (mismo patrón que sync/pay).
- [ ] **P2.2** Nginx: `location = /api/notifications/push-token` → Next **antes** del proxy genérico al gateway (si no, el gateway 405/404).
- [ ] **P2.3** Tests o script smoke (JWT válido → 200; sin JWT → 401).
- [ ] **P2.4** Commit: `feat(notif): POST/DELETE push-token with JWT and PoP`

**Acceptance:** APK con flag puede registrar; gateway SSE no se ve afectado.

---

### P3 — Servidor: despacho remoto (S3)

**Repo:** `tienda-virutal`  
**Doc detalle:** [01](../../../../../../informacion/2026/12/12/guias/v0.3.0/01-servidor-fcm-expo-push.md#s3)

- [ ] **P3.1** Tras Redis publish en `dispatchNotification`, fire-and-forget a Expo Push (tipos alto impacto: ver lista en 01).
- [ ] **P3.2** Payload `title`/`body`/`data` compatible con `resolveNotificationDataToRoute` (`orderId`, `orderNumber`, `link`).
- [ ] **P3.3** Invalid tokens: marcar `active=false` si Expo responde `DeviceNotRegistered`.
- [ ] **P3.4** Commit: `feat(notif): send Expo Push after personal dispatchNotification`

**Acceptance:** con token registrado y app killed, llega banner del SO en dispositivo con GMS/red a Google.

**Fuera de alcance P3 (opcional posterior):** FCM Admin directo (provider `FCM`); broadcast stock por Expo (caro / ruidoso — SSE/broadcast Redis basta en foreground).

---

### P4 — Servidor: secrets y ops (S4)

**Doc detalle:** [01](../../../../../../informacion/2026/12/12/guias/v0.3.0/01-servidor-fcm-expo-push.md#s4)

- [ ] **P4.1** Documentar/env en servidor: `EXPO_ACCESS_TOKEN` (o envío anónimo con límites) — **solo nombres**, sin valores en git.
- [ ] **P4.2** Feature flag servidor opcional `ENABLE_EXPO_PUSH_DISPATCH=true` para rollback.
- [ ] **P4.3** Commit docs ops si aplica: `docs(notif): Expo Push env and rollback flag`

---

### P5 — APK: registro y handlers (A1)

**Repo:** `kmcero-app`  
**Doc detalle:** [02-apk-cliente-fcm.md](02-apk-cliente-fcm.md)

- [ ] **P5.1** Confirmar body POST: hoy envía `{ pushToken, provider: 'EXPO', platform }` — alinear con servidor (`installationId` desde SecureStore si el contrato lo exige).
- [ ] **P5.2** Con flag on: seguir fail-soft ante red; loguear resultado para la card Settings.
- [ ] **P5.3** Handlers: asegurar que notificación **remota** en background no duplique banner absurdo en foreground (SSE ya muestra local; received listener ya es no-op).
- [ ] **P5.4** Tests unitarios existentes (`notificationRoute`, `pushChannels`) — extender si cambia contrato `data`.
- [ ] **P5.5** Commit: `feat(notif): align push-token register body and status for Settings`

**UI general:** no tocar.

---

### P6 — APK: estado push en Configuración → Actualizaciones (A2)

**Repo:** `kmcero-app`  
**Archivos:** `src/components/account/UpdatesPanel.tsx` y `PushRegistrationStatus.tsx` (embebidos en `AccountSettingsPanel`, con i18n `es`/`en`). Ubicación solicitada: bloque **Actualizaciones**.

- [x] **P6.1** Mostrar permiso denegado / flag off / token local / `backendRegistered` (Expo→FCM), y disponibilidad del token nativo FCM/APNs del teléfono. Un token local no equivale a registro confirmado por el servidor.
- [x] **P6.2** Integrado en Actualizaciones, sin navegación nueva y con suscripción al estado del registro. No mostrar el valor del token. Un intento fallido no conserva una confirmación previa.
- [ ] **P6.3** Commit: `feat(settings): show FCM/Expo push registration status card`

---

### P7 — Checklist dispositivo (A3)

**Doc:** [03-checklist-pruebas.md](../../../../../../informacion/2026/12/12/guias/v0.3.0/03-checklist-pruebas.md)

- [ ] Ejecutar A–E en staging (foreground, background, killed, sin GMS, VPN/Cuba).
- [ ] Anotar resultados en issue/PR (sin secretos).

---

## Commits sugeridos (resumen)

| Punto | Mensaje sugerido |
| --- | --- |
| P1 | `feat(notif): add DevicePushToken schema for Expo/FCM` |
| P2 | `feat(notif): POST/DELETE push-token with JWT and PoP` |
| P3 | `feat(notif): send Expo Push after personal dispatchNotification` |
| P4 | `docs(notif): Expo Push env and rollback flag` |
| P5 | `feat(notif): align push-token register body and status for Settings` |
| P6 | `feat(settings): show FCM/Expo push registration status card` |

Rama de trabajo habitual: `dev-zurita` (ambos repos).

---

## Fuera de alcance explícito

- Rediseño hub Más / Account / Shop / Pedidos.
- Foreground Service permanente para SSE 24/7 (alternativa documentada en v0.2.0; no sustituye killed).
- iOS App Store completo si el foco actual es APK Android (APNs queda en enum/provider para no pintar la esquina).
- ProductStockWatch por push (sigue PROPUESTA en informes oct-2026).
