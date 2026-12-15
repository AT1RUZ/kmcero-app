# TODO ops — puesta en marcha end-to-end (Expo Push → FCM)

[Índice v0.3.0](README.md) · Config resumida: [05-config-expo-firebase.md](05-config-expo-firebase.md) · Servidor: [01](01-servidor-fcm-expo-push.md) · APK: [02](../../../../../../feature/2026/12/12/guias/v0.3.0/02-apk-cliente-fcm.md) · Pruebas: [03](03-checklist-pruebas.md)

Guía **operativa** con casillas, orden estricto y bloques copy-paste.  
**No pegues** JWT, `EXPO_ACCESS_TOKEN`, JSON de service account, `google-services.json` ni pins en git/chat/issues.

---

## Estado del código (verificado en disco, dic 2026)

| Pieza | Repo / path | Estado |
| --- | --- | --- |
| Schema `DevicePushToken` + enum | `tienda-virutal/prisma/schema.prisma` | **Hecho** |
| Migración | `prisma/migrations/20261213010000_device_push_token/` | **Hecho** (pendiente `migrate deploy` en VPS) |
| `POST`/`DELETE` | `app/api/notifications/push-token/route.ts` | **Hecho** |
| Helpers upsert/deactivate | `lib/notifications/device-push-token.ts` | **Hecho** |
| Despacho Expo tras `dispatchNotification` | `lib/notifications/expo-push.ts` + `dispatch.ts` | **Hecho** (flag) |
| Env documentados | `.env.example`, `.env.local.example` | `ENABLE_EXPO_PUSH_DISPATCH`, `EXPO_ACCESS_TOKEN` |
| Nginx carve-out | `nginx/nginx.conf` + `.example` | `location = /api/notifications/push-token` → Next |
| SSE gateway | `cupet-push-gateway` / `location /api/notifications/` | **Intacto** |
| Cliente registro + SecureStore | `kmcero-app/src/lib/notifications/pushRegistration.ts` | **Hecho** (`fe4f468`) |
| Card Settings | `AccountSettingsPanel` `testID="account-push-registration"` | **Hecho** |
| Flag cliente | `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | Default off (`.env.example`) |
| `googleServicesFile` / `google-services.json` | `app.json` | **Aún no** en repo |
| Commits servidor | `tienda-virutal` `dev-zurita` | ~5–6 commits **sin push** (al redactar) |
| Commit APK | `kmcero-app` `dev-zurita` `fe4f468` | Cliente + card |

**Arquitectura v1:** Next → `https://exp.host/--/api/v2/push/send` con `ExponentPushToken[...]`. Expo entrega a FCM. El servidor KM CERO **no** usa Firebase Admin en v1.

**Canal Android remota:** `channelId: kmcero-alerts` (mismo id que `ALERTS_CHANNEL_ID` en la APK).

**Tipos que despachan Expo** (`expo-push.ts`): `PAYMENT_RECEIVED`, `ORDER_UPDATED`, `ORDER_CREATED`, `SHIPPING_UPDATE`, `CART_EXPIRATION`, `SECURITY_ALERT`, `NEW_MESSAGE`. No broadcast / `LOW_STOCK` / `PROMOTION` en v1.

---

## Orden estricto (no saltes)

```text
A Firebase → B Expo/EAS credentials → C Rebuild APK nativo
  → D Deploy servidor (migrate + env + Nginx + smoke)
  → E Flag/OTA cliente → F Prueba E2E → G Troubleshooting si falla
```

Si haces E antes de D: la card mostrará «Token local listo; servidor aún no confirma…» (esperado).  
Si haces F killed sin A–C: no llegará banner aunque el servidor despache.

---

## A. Firebase Console

### A.1 Proyecto

- [ ] Abre [Firebase Console](https://console.firebase.google.com/).
- [ ] Usa un proyecto existente de KM CERO **o** crea uno nuevo (un proyecto por producto).
- [ ] Nombre interno libre; anota el **Project ID** de Google Cloud (no es el EAS projectId).

### A.2 App Android

- [ ] **Add app** → Android.
- [ ] **Android package name** (exacto, sin typo):

```text
cu.cupet.isp.kmcerocliente
```

  Debe coincidir con `app.json` → `expo.android.package` y con el signing de la APK.
- [ ] Nickname opcional (ej. `KM CERO Android`).
- [ ] SHA-1 / SHA-256: opcional para este flujo Expo Push; útil si más adelante usas Auth/App Check. Puedes omitirlos en v1.
- [ ] Registra la app.

### A.3 Descargar `google-services.json`

- [ ] En la app Android del proyecto → **Download google-services.json**.
- [ ] Guárdalo **fuera de git** o en path local gitignored. El repo **hoy no** incluye el archivo ni `android.googleServicesFile` en `app.json`.
- [ ] **Nunca** commits del JSON completo ni lo pegues en issues.

Opciones de uso en build (elige **una** y documenta en ops internas):

| Opción | Qué hacer |
| --- | --- |
| A — archivo local | Colocar `./google-services.json` en raíz de `kmcero-app` + en `app.json` → `"android": { "googleServicesFile": "./google-services.json" }` + añadir `google-services.json` a `.gitignore` |
| B — EAS file secret | Subir como secret file en EAS y referenciarlo en el perfil de build (sin commitear el JSON) |

### A.4 Cloud Messaging API

- [ ] Abre [Google Cloud Console](https://console.cloud.google.com/) → mismo proyecto Firebase.
- [ ] **APIs & Services** → **Enable APIs** → busca **Firebase Cloud Messaging API** → Enable.
- [ ] (Si aparece) **Cloud Messaging** / FCM: confirma que no dependes de la **Server key legacy** (proyectos nuevos usan FCM HTTP v1).

### A.5 Service account FCM V1 (JSON)

- [ ] Google Cloud → **IAM & Admin** → **Service Accounts**.
- [ ] Crea o reutiliza una cuenta (ej. `firebase-adminsdk-…@….iam.gserviceaccount.com`).
- [ ] Rol: suficiente para FCM HTTP v1 (típicamente la que Firebase genera al crear el proyecto, o `Firebase Cloud Messaging Admin` / roles equivalentes documentados por Expo).
- [ ] **Keys** → **Add key** → JSON → descarga el archivo.
- [ ] Guarda el JSON solo en almacén de secretos / máquina ops. **No** lo pongas en el servidor Next de KM CERO (v1 no lo necesita).
- [ ] Este JSON se sube a **Expo Credentials** (sección B), no a `.env` de tienda.

### A.6 iOS / APNs

- [ ] Fuera de alcance APK actual. Dejar pendiente hasta build iOS.

**Checkpoint A:** package `cu.cupet.isp.kmcerocliente` registrado, `google-services.json` descargado, FCM API on, service account JSON listo para Expo.

---

## B. Expo Dashboard + EAS Credentials

### B.1 Proyecto EAS (ya en repo)

| Campo | Valor (repo) |
| --- | --- |
| Owner | `ceaalmeida` (`app.json` → `owner`) |
| Slug | `kmcero-app` |
| projectId | `6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b` |
| updates.url | `https://u.expo.dev/6d2a2721-0f5e-4e91-b6ed-a0f1da8cb06b` |

- [ ] Entra a [expo.dev](https://expo.dev) con la cuenta owner.
- [ ] Abre el proyecto con ese `projectId` (no crees un proyecto duplicado).

### B.2 Credenciales Android — FCM V1

- [ ] Proyecto → **Credentials** → Android → **Push Notifications** (o `eas credentials` en CLI).
- [ ] Sube el **FCM V1 service account JSON** del §A.5.
- [ ] Confirma que Expo muestra credenciales FCM V1 válidas (no “Server key” legacy salvo cuenta antigua).
- [ ] Inspección CLI (desde `kmcero-app`):

```bash
npx eas-cli credentials -p android
```

### B.3 Access token → `EXPO_ACCESS_TOKEN` (servidor)

- [ ] expo.dev → Account / Settings → **Access tokens**.
- [ ] Crea un token con permiso para **Push** / API de envío.
- [ ] Cópialo **una vez** a un gestor de secretos.
- [ ] En el VPS / `.env` de Next (tienda), variable:

```bash
EXPO_ACCESS_TOKEN=<pegar-solo-en-servidor>
```

- [ ] **Nunca** `EXPO_PUBLIC_*`. No commits. No chat.

Sin este token el código igual intenta `POST` a `exp.host` (header Authorization opcional en `expo-push.ts`); en prod **sí** debes ponerlo.

### B.4 `googleServicesFile` / secret file

- [ ] Completa la opción A o B del §A.3.
- [ ] Si usas archivo local, verifica que `app.json` apunta a la ruta **antes** del próximo `eas build`.
- [ ] Si usas EAS file secret, confirma que el perfil `production-apk` / `preview` lo inyecta en el path que espera Expo.

### B.5 (Opcional) Smoke desde dashboard

- [ ] Tras tener un `ExponentPushToken[...]` de un dispositivo de prueba, usa la herramienta Push del dashboard para un envío de prueba **antes** o **después** del cableado servidor.
- [ ] No pegues el token en tickets.

**Checkpoint B:** FCM V1 en Expo, access token guardado para servidor, google-services asociado al build.

---

## C. Rebuild APK (nativo)

### C.1 Por qué hace falta rebuild

| Cambio | ¿OTA (`eas update`) basta? | ¿`eas build` nativo? |
| --- | --- | --- |
| JS: `pushRegistration`, card Settings, strings i18n | **Sí** (misma `runtimeVersion` / `appVersion`) | No obligatorio |
| Flag `EXPO_PUBLIC_*` embebido en update | **Sí** si publicas OTA con ese env | O en el build |
| `google-services.json` / FCM nativo | **No** | **Sí** |
| Plugin `expo-notifications` nativo / Proguard | **No** | **Sí** |
| Primera vez que el binario no traía google-services | **No** | **Sí** |

Sin google-services en el APK instalado: `getExpoPushTokenAsync` / entrega FCM suelen fallar aunque el JS y el servidor estén bien.

### C.2 Profile recomendado

APK Apklis / CDN (repo):

```bash
npx eas-cli build -p android --profile production-apk
```

- Perfil: `eas.json` → `production-apk` (`extends: production`, `buildType: apk`, canal EAS Update `production-apk`).
- Alternativa staging: `--profile preview` (también APK).

### C.3 Env EAS a poner (cliente)

En **EAS Environment variables** del entorno que use el perfil (`production` para `production-apk`, o `preview`):

| Variable | Valor / nota |
| --- | --- |
| Todas las de prod habituales | Ver `docs/informacion/2026/12/11/eas-production-env-checklist.md` (TLS, bootstrap, API URL, etc.) |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | `true` **solo** cuando D (servidor) ya responda 2xx en staging/prod; si rebuildas antes, puedes dejar `false` y activar luego vía OTA |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | Opcional; ya está en `app.json` → `extra.eas.projectId` |

`eas.json` **no** fija hoy el flag push; va por dashboard EAS / `.env` local / env al publicar update.

### C.4 Comandos copy-paste

```bash
# Desde kmcero-app, rama con fe4f468+ (cliente push)
git status
npx eas-cli build -p android --profile production-apk

# Tras instalar el APK nuevo en el teléfono de prueba (GMS)
# Si el flag aún no iba en el build, OTA al canal production-apk:
# npx eas-cli update --channel production-apk --message "enable push register"
```

- [ ] Instala el **nuevo** APK (no reutilices un binario viejo sin google-services).
- [ ] Confirma que el canal OTA del dispositivo es `production-apk` (o el del perfil que usaste).

**Checkpoint C:** APK nativo con google-services + notifications; listo para registrar token cuando el servidor esté up.

---

## D. Deploy servidor (`tienda-virutal`)

Rama de trabajo: `dev-zurita`. Commits locales típicos (nombres):

1. `feat(notif): add DevicePushToken schema…`
2. `feat(notif): POST/DELETE push-token…`
3. `fix(nginx): carve-out push-token…`
4. `feat(notif): send Expo Push after…dispatchNotification`
5. `docs(notif): Expo Push env…`

### D.1 Git — push / merge

- [ ] En PC: revisa `git status` / `git log` en `tienda-virutal`.
- [ ] Push a `origin/dev-zurita` cuando ops lo autorice:

```bash
# PowerShell — solo cuando el equipo pida push
git push -u origin HEAD
```

- [ ] En VPS: pull de la rama desplegada (o merge a la rama que use `deploy-dual-vps.sh` / `GIT_BRANCH`).
- [ ] Deploy habitual desde PC:

```bash
# Desde tienda-virutal (credenciales en .deploy.env; no las pegues aquí)
./scripts/deploy-from-pc.sh
```

El script de build **omite** `prisma migrate` en la imagen (`scripts/docker-next-build.sh`). La migración es un paso **manual** en BD (§D.2).

### D.2 Prisma migrate

Migración en repo:

```text
prisma/migrations/20261213010000_device_push_token/migration.sql
```

Crea enum `DevicePushProvider` (`EXPO` \| `FCM` \| `APNS`) y tabla `DevicePushToken`.

- [ ] En el host/contenedor con acceso a la BD de producción (mismo `DATABASE_URL` que Next):

```bash
npx prisma migrate deploy
```

- [ ] Verifica (psql / Prisma Studio / SQL admin) que existe la tabla `DevicePushToken`.
- [ ] **No** uses `migrate reset` en prod.

### D.3 Variables de entorno (Next)

En `.env` del VPS (ambos nodos si dual), **añadir** (valores solo en servidor):

```bash
# Rollback: ausente/false = solo SSE/Redis (despacho Expo no corre)
ENABLE_EXPO_PUSH_DISPATCH=true

# Bearer hacia https://exp.host/--/api/v2/push/send
EXPO_ACCESS_TOKEN=<token-expo-del-paso-B>
```

- [ ] Confirma que **no** hay typo (`ENABLE_EXPO_PUSH_DISPATCH`, no `EXPO_PUBLIC_…`).
- [ ] Reinicia / recrea contenedores Next para que lean el env (según tu compose habitual tras editar `.env`).
- [ ] Flag off = rollback inmediato sin tocar schema.

Referencia en repo: `.env.example` (líneas Expo Push) y `.env.local.example` (~§ Expo Push).

### D.4 Nginx — carve-out + reload

Código fuente ya incluye el bloque en `nginx/nginx.conf` y `nginx/nginx.conf.example`:

```nginx
# Exact match ANTES del location /api/notifications/ (gateway SSE)
location = /api/notifications/push-token {
    # … proxy_pass hacia upstream Next (nextjs_dev / nextjs_backend)
}
```

- [ ] En el Nginx de **producción** (a veces es copia distinta al repo): confirma que existe `location = /api/notifications/push-token` **antes** de `location /api/notifications/`.
- [ ] Upstream Next: mismo patrón que `/api/graphql` / seller (en repo: `http://nextjs_dev`).
- [ ] `location /api/notifications/` sigue a `cupet-push-gateway:8080` (stream / ack / health).
- [ ] Valida y recarga:

```bash
nginx -t
# reload según ops (docker exec nginx … / systemctl reload nginx)
nginx -s reload
```

Verificación rápida de rutas:

```bash
# SSE gateway (debe seguir OK)
curl -sS "https://www.kmcero.cu/api/notifications/health"

# Sin auth → 401 de Next (NO 404 del gateway ni HTML)
curl -sS -o /dev/null -w "%{http_code}\n" -X POST "https://www.kmcero.cu/api/notifications/push-token" \
  -H "Content-Type: application/json" \
  -d "{}"
```

Esperado sin JWT: **401** JSON `{ "ok": false, "error": "No autenticado" }`.  
Si ves **404/405** del gateway o página Next genérica mal ruteada → el carve-out no está activo en ese host.

Doc ops Nginx: `tienda-virutal/docs/feature/2026/09/14/nginx-push-gateway-produccion.md`.

### D.5 Smoke `POST` push-token con JWT (+ PoP / x-dp)

El endpoint exige (código real):

- Bearer JWT buyer (`role: BUYER`, `isActive`)
- PoP (`enforceAppPop`, operation `push-token`)
- Device pass (`x-dp` / `checkDevicePass`)
- Body: `pushToken` + `provider` (`EXPO` \| `FCM` \| `APNS`)

La APK oficial ya manda JWT + PoP + `x-dp`. Para smoke manual desde curl **completo** necesitas los mismos headers de app (difícil de fabricar a mano). Opciones:

1. **Preferida:** login en APK con flag on → card «registrado» + fila en BD.
2. **Ops con sesión de prueba:** captura de request real (proxyman) y replay **sin** pegar secretos en tickets.
3. Curl mínimo (solo prueba de ruteo → 401):

```bash
curl -sS -X POST "https://www.kmcero.cu/api/notifications/push-token" \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <JWT_BUYER_NO_PEGAR_EN_CHAT>" \
  -d "{\"pushToken\":\"ExponentPushToken[smoke-test]\",\"provider\":\"EXPO\",\"platform\":\"android\"}"
```

Sin PoP/`x-dp` válidos: 401/403/challenge opaco — **no** confundir con “Nginx mal”.  
Con APK OK: respuesta 200:

```json
{ "ok": true, "id": "<cuid>", "provider": "EXPO", "active": true }
```

- [ ] SQL smoke (ops): `SELECT id, "userId", provider, active, platform FROM "DevicePushToken" ORDER BY "updatedAt" DESC LIMIT 5;`
- [ ] Confirma salida del servidor a `exp.host` (firewall/DNS). Sin eso, registro OK pero killed no llega.

**Checkpoint D:** migrate aplicada, env on, Nginx carve-out vivo, POST llega a Next, SSE health OK.

---

## E. APK / OTA cliente

### E.1 Flag

```bash
EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true
```

- Lectura: `pushRegisterEnabled()` en `pushRegistration.ts` (solo `true` exacto tras trim/lower).
- [ ] Ponlo en EAS env del perfil **o** al publicar OTA:

```bash
# Ejemplo: update al canal del APK instalado
npx eas-cli update --channel production-apk --message "v0.3.0 enable push token register"
```

### E.2 OTA vs nativo (recordatorio)

- [ ] JS + flag → OTA OK si el APK ya tiene google-services / plugin notifications.
- [ ] Si el APK instalado es **anterior** a google-services → vuelve a §C (rebuild).

### E.3 Login → card Configuración

Flujo código:

```text
Auth authenticated → registerLocalPushToken() + attachPushHandlers()
  → permisos → canal kmcero-alerts
  → (flag) getExpoPushTokenAsync(projectId) → SecureStore
  → POST /api/notifications/push-token { pushToken, provider: EXPO, platform, installationId? }
Logout → DELETE (body opcional installationId) → soft inactive
```

UI: **Más** → **Configuración** → sección «Notificaciones remotas» (`testID="account-push-registration"`).

| Estado UI | Clave i18n | Texto (es) |
| --- | --- | --- |
| Flag off | `account_push_flag_off` | Registro push remoto desactivado en este build. |
| Sin permiso | `account_push_permission_denied` | Permiso de notificaciones no concedido. |
| Pendiente | `account_push_pending` | Comprobando registro push del dispositivo… |
| Backend 2xx | `account_push_registered` | Dispositivo registrado para notificaciones remotas (Expo Push → FCM). |
| Token local, POST falló | `account_push_local_only` | Token local listo; servidor aún no confirma registro (¿endpoint / red?). |
| Error | `account_push_error` | No se pudo completar el registro push en este dispositivo. |
| Nota sin GMS | `account_push_no_gms_note` | Entrega FCM puede fallar sin Google Play Services. |

Checklist:

- [ ] Flag off → mensaje desactivado; resto de Settings (OTA/tema) intacto.
- [ ] Flag on + servidor OK → «Dispositivo registrado…».
- [ ] Flag on + 404/Nginx malo → «Token local listo; servidor aún no confirma…» (app usable).
- [ ] Conceder permiso de notificaciones en el diálogo del SO.

**Checkpoint E:** card en «registrado» en dispositivo GMS de prueba.

---

## F. Prueba end-to-end

Detalle ampliado: [03-checklist-pruebas.md](03-checklist-pruebas.md). Resumen ops:

### F.0 Preparación

- [ ] Buyer de prueba con sesión válida.
- [ ] Fila `DevicePushToken` `active=true` provider `EXPO`.
- [ ] `ENABLE_EXPO_PUSH_DISPATCH=true` + token Expo en servidor.
- [ ] Forma de disparar un tipo de la lista Expo (pago real, cambio de pedido, o script interno que llame `dispatchNotification` — **no** basta con `PUBLISH` Redis solo si pruebas killed).

### F.1 Foreground (SSE)

- [ ] App abierta, stream activo.
- [ ] Disparar notif personal → banner local + inbox.
- [ ] Evitar/aceptar un solo banner (handler recibido remoto es no-op en foreground si ya hay SSE).

### F.2 Background (sin force-stop)

- [ ] Home / segundo plano.
- [ ] Disparar notif → banner del SO (GMS + red OK).
- [ ] Tap → navega según `data` (`orderId` / `orderNumber` / `link`).

### F.3 Killed / force-stop

- [ ] Force-stop desde recientes.
- [ ] Disparar notif → banner **sin** abrir la app.
- [ ] Tap cold-start → ruta pendiente (`getLastNotificationResponseAsync`).
- [ ] Con flag servidor **off**: no llega banner killed → confirma que SSE solo no basta.

### F.4 Sin GMS

- [ ] Foreground SSE sigue.
- [ ] Killed remoto puede fallar — **esperado**.
- [ ] Card puede mostrar nota GMS o `local_only` / error de token.

### F.5 Cuba / VPN

- [ ] POST a `www.kmcero.cu` suele funcionar (mismo origen API).
- [ ] Entrega FCM depende de llegar a Google/Expo desde el teléfono.
- [ ] Servidor cubano necesita salida a `exp.host` para despachar.
- [ ] No exigir fix de código por bloqueo de red; documentar resultado.

### F.6 Logout

- [ ] Logout → tokens inactive; otro usuario en el mismo dispositivo no hereda pushes del anterior tras re-registro.

**Checkpoint F:** al menos un PASS en killed con GMS + red completa.

---

## G. Troubleshooting

| Síntoma | Causas probables | Qué revisar |
| --- | --- | --- |
| **404** en `POST /api/notifications/push-token` | Nginx sin carve-out; tráfico cae en gateway; deploy viejo sin route Next | `location =` antes de `/api/notifications/`; `nginx -t` + reload; curl sin auth debe ser **401** Next, no 404 gateway |
| **405** en push-token | Gateway recibió el POST | Mismo fix Nginx |
| Card «servidor aún no confirma» (`local_only`) | Flag on pero POST ≠ 2xx: 401/403 PoP/dp, 404, red, migrate no aplicada | Logs Next `[push-token]`; fila BD; headers app; Nginx |
| Card «desactivado en este build» | `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` ≠ `true` en el JS embebido | EAS env / OTA al canal correcto; reiniciar app tras update |
| Permiso denegado | Usuario rechazó notificaciones | Ajustes del SO → app → notificaciones |
| No llega push **killed** | Flag servidor off; sin tokens activos; tipo fuera de lista Expo; sin `EXPO_ACCESS_TOKEN` / error HTTP a exp.host; APK sin google-services; sin GMS; red bloquea FCM | Logs `[notif-dispatch] expo push…`; `DevicePushToken`; rebuild §C; VPN/GMS |
| Llega en foreground pero no killed | Solo SSE vivo; despacho Expo no corre o FCM no entrega | Confirmar `ENABLE_EXPO_PUSH_DISPATCH`; ticket Expo |
| Expo ticket `DeviceNotRegistered` | Token inválido/desinstalación | Código marca `active=false` automáticamente |
| Expo ticket otros `error` | Credenciales FCM V1 mal en Expo; projectId mismatch; mensaje mal formado | Credentials Expo §B; `projectId` `6d2a2721-…`; canal `kmcero-alerts` |
| HTTP no-OK a exp.host | Firewall salida VPS; token Expo inválido; rate limit Expo | Salida DNS/443 a `exp.host`; regenerar access token |
| Doble banner foreground | SSE local + remoto | Aceptable acotar; handler received es no-op — revisar si server manda data-only vs notification |
| Logout no limpia | DELETE falló fail-soft; flag off | Flag on; Network DELETE; BD `active` |
| `prisma` error al upsert | Migración no desplegada | `migrate deploy` §D.2 |
| Curl 401/403 con JWT “a mano” | Falta PoP / x-dp | Usar APK para smoke completo |

---

## Rollback rápido

| Qué apagar | Cómo |
| --- | --- |
| Dejar de enviar pushes remotos | `ENABLE_EXPO_PUSH_DISPATCH=false` (o quitar) + restart Next |
| Dejar de registrar tokens desde APK | `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=false` + OTA/rebuild |
| SSE | **No tocar** — sigue independiente |

---

## Referencias de paths (no inventar)

| Qué | Path |
| --- | --- |
| Route push-token | `tienda-virutal/app/api/notifications/push-token/route.ts` |
| Upsert helpers | `tienda-virutal/lib/notifications/device-push-token.ts` |
| Expo send | `tienda-virutal/lib/notifications/expo-push.ts` |
| Hook dispatch | `tienda-virutal/lib/notifications/dispatch.ts` |
| Schema + migration | `prisma/schema.prisma`, `prisma/migrations/20261213010000_device_push_token/` |
| Nginx | `tienda-virutal/nginx/nginx.conf` |
| Cliente registro | `kmcero-app/src/lib/notifications/pushRegistration.ts` |
| Canales | `kmcero-app/src/lib/notifications/pushChannels.ts` |
| Card UI | `kmcero-app/src/components/account/AccountSettingsPanel.tsx` |
| Endpoints tipados | `kmcero-app/src/api/endpoints.ts` → `notificationsPushToken*` |
| EAS / package | `kmcero-app/eas.json`, `app.json` |
| Checklist env prod APK | `kmcero-app/docs/informacion/2026/12/11/eas-production-env-checklist.md` |

---

## Top 10 (resumen ejecutivo)

1. Firebase: app Android `cu.cupet.isp.kmcerocliente` + `google-services.json` + FCM API + service account V1.  
2. Expo Credentials: subir FCM V1; crear Access Token → `EXPO_ACCESS_TOKEN` en servidor.  
3. Wire `googleServicesFile` (local gitignored o EAS file secret).  
4. `eas build -p android --profile production-apk` e instalar APK nuevo.  
5. Push/deploy `tienda-virutal` `dev-zurita` (código + Nginx conf).  
6. `npx prisma migrate deploy` (migración `DevicePushToken`).  
7. `.env`: `ENABLE_EXPO_PUSH_DISPATCH=true` + `EXPO_ACCESS_TOKEN`; restart Next.  
8. Reload Nginx; verificar carve-out (POST sin auth → 401 Next) y SSE health.  
9. Cliente: `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` (EAS/OTA); login → card «registrado».  
10. Probar killed en dispositivo **con GMS**; documentar Cuba/VPN/sin GMS como limitaciones de entrega.
