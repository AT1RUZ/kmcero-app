# Config Expo + Firebase (+ servidor) — Expo Push → FCM

[Índice v0.3.0](README.md) · Plan: [00](../../../../../../feature/2026/12/12/guias/v0.3.0/00-plan-implementacion.md) · Servidor: [01](01-servidor-fcm-expo-push.md) · APK: [02](../../../../../../feature/2026/12/12/guias/v0.3.0/02-apk-cliente-fcm.md)

Checklist **resumida** de lo que hay que configurar fuera del código. Solo nombres de secretos; nunca pegues valores en git/chat.

**Puesta en marcha end-to-end (TODO ops detallado, orden A→G):** [06-todo-ops-puesta-en-marcha.md](06-todo-ops-puesta-en-marcha.md).

**Arquitectura v1 (repo):** el servidor Next llama a **Expo Push API** (`exp.host`) con tokens `ExponentPushToken[...]`. Expo entrega a **FCM/APNs**. No hace falta que KM CERO envíe FCM Admin desde el servidor en v1.

---

## Estado verificado en disco (no inventar)

| Pieza | Estado |
| --- | --- |
| `app.json` → `android.package` / iOS bundle | `cu.cupet.isp.kmcerocliente` |
| EAS `projectId` | `6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b` (`extra.eas.projectId` + `updates.url`) |
| Plugin `expo-notifications` | **Sí** en `app.json` |
| `android.googleServicesFile` / `google-services.json` | **No está** en el repo ni en `app.json` |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` en `eas.json` | **No** — solo documentado en `.env.example` (default off) |
| `DevicePushToken` + migración + `POST`/`DELETE` | **Hecho** en `tienda-virutal` (deploy migrate pendiente en VPS) |
| Despacho a `exp.host` desde `dispatchNotification` | **Hecho** (`lib/notifications/expo-push.ts`, flag) |
| `EXPO_ACCESS_TOKEN` / `ENABLE_EXPO_PUSH_DISPATCH` | En `.env.example` / `.env.local.example` del servidor |
| Nginx carve-out `push-token` → Next | En `nginx/nginx.conf` (reload en VPS pendiente) |
| Card Settings APK | **Hecho** (`fe4f468`, `account-push-registration`) |

---

## 1. Firebase Console

- [ ] Crear o reutilizar un proyecto Firebase (uno por producto KM CERO; no hace falta “App Check” para este flujo).
- [ ] Añadir app **Android** con package name exacto: `cu.cupet.isp.kmcerocliente` (mismo que `app.json`).
- [ ] Descargar `google-services.json`.
- [ ] **No commitear** el JSON si contiene datos sensibles de proyecto; preferir archivo local / EAS file secret (ver §2). El repo **hoy no** incluye este archivo.
- [ ] En Google Cloud del mismo proyecto: asegurar **Firebase Cloud Messaging API** (FCM) habilitada.
- [ ] Para Expo SDK 50+ / EAS actual: generar **service account** con rol que permita FCM HTTP v1 (JSON de cuenta de servicio). Expo ya **no** usa la “Server key” legacy de Cloud Messaging para proyectos nuevos — sube credenciales **FCM V1** al dashboard de Expo (ver §2 / §4).
- [ ] iOS / APNs: fuera del foco APK actual; dejar para cuando haya build iOS.

---

## 2. Expo / EAS (cliente)

### Ya configurado en repo

- [x] `extra.eas.projectId` = `6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b`
- [x] `updates.url` = `https://u.expo.dev/6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b`
- [x] Canales EAS: `development` / `preview` / `production` / `production-apk` (`eas.json`)
- [x] `runtimeVersion.policy` = `appVersion` (OTA solo si misma `version` de app)

### Pendiente ops (no está en repo)

- [ ] Colocar `google-services.json` para el **build nativo** Android, por ejemplo:
  - `app.json` → `"android": { "googleServicesFile": "./google-services.json" }` (ruta local gitignored), **o**
  - archivo inyectado vía EAS (file secret / path documentado por Expo) — **elige una** y documenta en ops internas; el repo aún no fija el path.
- [ ] Subir credenciales **FCM V1** (JSON service account) en [Expo dashboard](https://expo.dev) → proyecto `kmcero-app` → **Credentials** / Push Notifications (Android). Comando útil de inspección: `eas credentials` (perfil Android).
- [ ] Confirmar que el build de producción/preview se hizo **después** de tener `google-services` + FCM V1 en Expo. Sin eso, `getExpoPushTokenAsync` / entrega FCM suelen fallar aunque el JS esté bien.
- [ ] **Canal OTA vs build nativo:**
  - Cambios JS (`pushRegistration`, card Settings, flag embebido al publicar update) → `eas update` al canal del APK instalado.
  - `google-services.json`, plugin nativo, Proguard, versión de `expo-notifications` nativa → **nuevo APK/AAB** (`eas build`).

### FCM Server key vs FCM V1

- [ ] Usar **FCM V1** (service account) en Expo. No configurar Server key legacy salvo que Expo/dashboard lo exija explícitamente en una cuenta antigua (no documentado en este repo).

---

## 3. Variables de entorno

### App / EAS (cliente)

| Variable | Dónde | Notas (repo) |
| --- | --- | --- |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | `.env` local / **EAS env o secret del perfil** / env al publicar OTA | Documentada en `.env.example`; **no** está en `eas.json`. Solo `true` tras S2 OK en staging. |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | Opcional | Fallback si no hay `Constants.expoConfig.extra.eas.projectId`. En builds EAS normales **no hace falta**: ya está en `app.json`. |

El código lee el projectId así (orden): `extra.eas.projectId` → `easConfig.projectId` → `EXPO_PUBLIC_EAS_PROJECT_ID` (`pushRegistration.ts`).

### Servidor (Next / `tienda-virutal`)

Nombres en `.env.example` / `.env.local.example` (y [01 §S4](01-servidor-fcm-expo-push.md#s4)):

| Variable | Rol |
| --- | --- |
| `EXPO_ACCESS_TOKEN` | Bearer hacia `https://exp.host/--/api/v2/push/send` (recomendado en prod). **Nunca** `EXPO_PUBLIC_*`. |
| `ENABLE_EXPO_PUSH_DISPATCH` | Feature flag rollback: si false/ausente, solo SSE. Valores: `true` / `1` / `on` / `yes`. |
| `JWT_SECRET` | **Ya existe** — auth buyer; no mezclar con token Expo. |

Firebase Admin / JSON de service account en el **servidor KM CERO**: solo si más adelante implementan provider `FCM` nativo (fuera de v1 Expo).

---

## 4. Expo dashboard (cuenta del owner)

Owner del proyecto en `app.json`: `ceaalmeida`.

- [ ] Proyecto EAS = slug `kmcero-app` / id `6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b`.
- [ ] **Access token** (Account → Access tokens): crear token con permiso para Push API; guardarlo solo en secretos del servidor como `EXPO_ACCESS_TOKEN`.
- [ ] **Push notifications / Android:** credenciales FCM V1 subidas (mismo proyecto Firebase del §1).
- [ ] (Opcional smoke) herramienta “Push notifications” del dashboard hacia un `ExponentPushToken[...]` de prueba **antes** de cablear S3 en Next.

---

## 5. Qué NO hace falta (si usan solo Expo Push v1)

- [ ] **No** hace falta Firebase Admin SDK ni service account en el servidor Next para enviar pushes en v1.
- [ ] **No** hace falta que el backend envíe a FCM HTTP directo; solo a `exp.host` con el Expo Push Token.
- [ ] **No** hace falta registrar en backend el token nativo FCM (`getDevicePushTokenAsync`) en v1 — la APK puede guardarlo local; el POST actual usa `provider: 'EXPO'`.
- [ ] **No** meter Prisma/Firebase dentro de `cupet-push-gateway` (sigue solo SSE).
- [ ] **No** broadcast masivo Expo para stock en v1 (caro / ruidoso; SSE broadcast basta en foreground).

---

## 6. Orden recomendado de pasos

Detalle con casillas y copy-paste: **[06-todo-ops-puesta-en-marcha.md](06-todo-ops-puesta-en-marcha.md)**.

1. Firebase: app Android `cu.cupet.isp.kmcerocliente` + `google-services.json` + Cloud Messaging API + service account FCM V1.
2. Expo dashboard / `eas credentials`: subir FCM V1; asociar `google-services` al build Android; Access Token → `EXPO_ACCESS_TOKEN`.
3. **Rebuild** APK (`production-apk`) que incluya google-services + notifications nativas.
4. Deploy servidor: push/merge + `prisma migrate deploy` + Nginx carve-out en VPS + `ENABLE_EXPO_PUSH_DISPATCH` + `EXPO_ACCESS_TOKEN`.
5. Smoke: POST sin auth → 401 Next; APK → card «registrado» + fila `DevicePushToken`.
6. Encender `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` (EAS env / OTA al canal correcto) si aún no iba en el build.
7. Probar checklist [03](03-checklist-pruebas.md) (foreground / background / killed / sin GMS / VPN).

---

## 7. Nota Cuba / VPN / GMS

- El **POST** de registro al API `www.kmcero.cu` suele funcionar sin Google (mismo origen que el resto de la app).
- La **entrega** del banner con app killed pasa por infraestructura **Expo → Google FCM** hacia el teléfono: hace falta GMS (o equivalente) y salida de red hacia Google/Expo.
- Sin GMS o con FCM bloqueado: SSE + notificaciones locales en foreground **siguen**; killed remoto puede fallar — esperado (ver [03 §D–E](03-checklist-pruebas.md)). No es bug de schema.
- El servidor cubano **no** necesita VPN hacia Google para el hot path de registro de tokens; sí necesita salida a `exp.host` cuando `ENABLE_EXPO_PUSH_DISPATCH` esté activo (o el push no saldrá).

---

## Referencias rápidas

| Qué | Dónde |
| --- | --- |
| Package / projectId | `app.json` |
| Canales build | `eas.json` |
| Flag cliente | `.env.example` → `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` |
| Registro token APK | `src/lib/notifications/pushRegistration.ts` |
| Endpoint servidor | `tienda-virutal/app/api/notifications/push-token/route.ts` |
| Secrets servidor (nombres) | [01 §S4](01-servidor-fcm-expo-push.md#s4) |
