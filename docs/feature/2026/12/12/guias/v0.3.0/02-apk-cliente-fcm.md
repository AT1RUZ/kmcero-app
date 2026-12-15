# APK — cliente FCM / Expo Push

[Índice v0.3.0](../../../../../../informacion/2026/12/12/guias/v0.3.0/README.md) · [Plan](00-plan-implementacion.md) · Gap previo: [v0.2.0/01-notificaciones-background.md](../../../../../../informacion/2026/12/12/guias/v0.2.0/01-notificaciones-background.md)

**Restricción UI:** no rediseñar la APK. **Único** cambio visual: card de estado de registro en **Configuración** (`AccountSettingsPanel`).

---

## Qué ya existe (no reescribir de cero)

| Pieza | Archivo | Estado |
| --- | --- | --- |
| Paths REST tipados | `src/api/endpoints.ts` → `notificationsPushToken*` | **EXISTENTE** (marcados §7.5) |
| Flag env | `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` (`.env.example`) | **EXISTENTE** default off |
| Registro + SecureStore | `src/lib/notifications/pushRegistration.ts` | **EXISTENTE** fail-soft |
| Permisos + canal `kmcero-alerts` | `pushChannels.ts` + registro/SSE | **EXISTENTE** |
| Handlers received / response / cold-start | `attachPushHandlers` | **EXISTENTE** |
| Tap → ruta | `notificationRoute.ts` | **EXISTENTE** |
| Arranque con sesión | `AuthContext`: SSE + `registerLocalPushToken` + handlers | **EXISTENTE** |
| Logout DELETE | `unregisterPushTokenOnBackend` en logout | **EXISTENTE** |
| Navegación pendiente | `App.tsx` suscribe `subscribeNotificationRoutes` | **EXISTENTE** |
| Card estado FCM en Settings | `AccountSettingsPanel.tsx` | **PROPUESTA** (único UI) |

---

## Flag de entorno

```bash
# .env / EAS secret (cliente)
EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true
# Opcional si no viene de Constants.expoConfig.extra.eas.projectId
# EXPO_PUBLIC_EAS_PROJECT_ID=<uuid-eas>
```

Comportamiento actual (`pushRegisterEnabled`):

- Flag **false**: pide permisos + canales (para banners locales SSE); **no** llama a Expo Push Token ni POST.
- Flag **true**: `getExpoPushTokenAsync` → SecureStore → `POST` body `{ pushToken, provider: 'EXPO', platform }` → `backendRegistered` si 2xx. 404/red → no tumba la app.
- También intenta `getDevicePushTokenAsync` (FCM/APNs nativo) y lo guarda local; **hoy no lo envía al backend** (v1 servidor espera Expo).

**Cuándo encender en producción:** solo tras S2 en staging (endpoint vivo + Nginx carve-out).

---

## Registro de token (trabajo P5)

### Flujo objetivo

```text
Login / sesión authenticated
  → registerLocalPushToken()
      → permisos
      → canales Android
      → (flag) Expo Push Token + optional device token
      → POST /api/notifications/push-token
  → attachPushHandlers()
Logout
  → unregisterPushTokenOnBackend()  # DELETE
  → stopPushSse()
```

### Alineación body (PROPUESTA menor)

Si el servidor exige `installationId`, leerlo de SecureStore / meta de attest (ya existe `installationId` en storage de seguridad) y añadirlo al JSON **sin** cambiar otras pantallas.

Opcional v1.1: segundo POST o mismo body con `provider: 'FCM'` + `deviceToken` si ops quiere FCM Admin directo — **no** bloquea v1 con solo Expo.

### Persistencia estado para Settings

Hoy `PushRegistrationResult` es efímero. **PROPUESTA:** persistir último resultado en SecureStore o módulo memoria + evento ligero para que la card lea:

- `granted`
- `backendRegisterEnabled` (flag)
- `backendRegistered`
- presencia de token Expo / device
- timestamp opcional

Sin pantallas nuevas: la card solo **muestra**.

---

## Handlers background / killed

| Escenario | Comportamiento esperado |
| --- | --- |
| Foreground + SSE | Banner local desde `sseClient`; listener `addNotificationReceivedListener` es **no-op** (evitar doble banner si también llega remoto) |
| Background / killed | SO muestra notificación remota (Expo→FCM); tap → `addNotificationResponseReceivedListener` / `getLastNotificationResponseAsync` → `resolveNotificationDataToRoute` → `setPendingNotificationRoute` → `App.tsx` navega |
| App vuelve a active | SSE reconnect + `?since=` backlog (EXISTENTE); no sustituye push killed |

**No implementar** Foreground Service SSE en este plan.

Payload `data` remoto debe incluir al menos uno de: `orderId`, `orderNumber`, `link` (ver tests `notificationRoute.test.ts`).

---

## Único UI: card en Configuración {#settings-card}

**Archivo:** `src/components/account/AccountSettingsPanel.tsx`  
**Hoy:** sección Configuración con card de versión/OTA/tema (`testID="account-config"`).

### PROPUESTA UI (mínima)

Añadir **segunda** card (o bloque dentro del mismo panel) debajo, p. ej. `testID="account-push-registration"`:

| Estado | Texto sugerido (es) |
| --- | --- |
| Flag off | «Registro push remoto desactivado en este build.» |
| Sin permiso | «Permiso de notificaciones no concedido.» |
| Token local OK, backend no | «Token local listo; servidor aún no confirma registro (¿endpoint / red?).» |
| `backendRegistered` | «Dispositivo registrado para notificaciones remotas (Expo Push → FCM).» |
| Sin GMS / fallo device token | Puede mostrar registrado Expo igual; nota: «Entrega FCM puede fallar sin Google Play Services.» |

Estilo: reutilizar `styles.card` existente (border, padding, tipografía del panel). **No** nuevos flujos de navegación, **no** toggles de rediseño global, **no** tocar Shop/Pedidos/Más hub.

i18n: claves nuevas en `src/i18n/es.ts` y `en.ts` únicamente para estos strings.

---

## Archivos a tocar (alcance cerrado)

| Acción | Path |
| --- | --- |
| Modificar | `src/lib/notifications/pushRegistration.ts` (body/status persist) |
| Modificar | `src/components/account/AccountSettingsPanel.tsx` (card) |
| Modificar | `src/i18n/es.ts`, `src/i18n/en.ts` (strings card) |
| Posible | tests bajo `src/lib/notifications/*.test.ts` |
| Posible | `.env.example` comentario si cambia contrato |
| **No tocar** | pantallas Shop, Pedidos, Login, tema global, tab bar, modales producto |

---

## Dependencia servidor

Sin S2+S3, la card puede mostrar «token local / no registrado en servidor» con flag on — comportamiento esperado y útil para QA.
