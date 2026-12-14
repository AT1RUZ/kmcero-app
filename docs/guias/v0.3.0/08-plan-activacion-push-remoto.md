# Plan de activación de notificaciones push remotas (v0.3.0)

Estado: **en ejecución** — 2026-12-13
Alcance: app `kmcero-app` + API `tienda-virutal`.
Objetivo: que la APK oficial registre el token Expo, el backend lo guarde y las notificaciones lleguen con la app en background/cerrada.

> Regla: no se considera terminado hasta probar en un teléfono real con Google Play Services, con la app en foreground, background y proceso cerrado.

---

## 0. Estado actual y causa de los mensajes

En la card **Cuenta → Configuración → Notificaciones remotas**:

- “Registro push remoto desactivado en este build” → `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` no está en `true` en el bundle.
- “Token del teléfono (FCM/APNs): no obtenido en el último intento” → consecuencia del flag apagado: `registerLocalPushToken()` sale antes de llamar a `getDevicePushTokenAsync()` y persiste `hasDeviceToken: false`.

Código implicado:

- `src/lib/notifications/pushRegistration.ts:111-113` → lee el flag.
- `src/lib/notifications/pushRegistration.ts:343-361` → retorno temprano con flag apagado.
- `src/lib/notifications/pushRegistration.ts:375` → obtención del token FCM, solo si el flag está activo.
- `src/components/account/PushRegistrationStatus.tsx` → card de estado.
- `src/i18n/es.ts:755-769` → textos.

Servidor: variables ya definidas en producción:

```bash
ENABLE_EXPO_PUSH_DISPATCH=true
EXPO_ACCESS_TOKEN=<rotar, fue expuesto en un chat>
```

`ENABLE_EXPO_PUSH` no la lee ningún archivo del backend; solo se usa `ENABLE_EXPO_PUSH_DISPATCH`.

---

## 1. Nginx: por qué el endpoint sigue dando 404

Síntoma:

```bash
curl -i -X POST https://www.kmcero.cu/api/notifications/push-token
# HTTP/1.1 404 Not Found
# {"error":"not_found"}
```

Ese JSON lo genera el gateway SSE:

- `services/push-gateway/server.mjs:353`

No lo genera Next. Por tanto, la petición sigue llegando a `push_gateway_backend`, no a Next.

El bloque correcto ya existe en el repo:

- `nginx/nginx.conf:350` → `location = /api/notifications/push-token` → `proxy_pass http://nextjs_dev;`
- `nginx/nginx.conf:367` → `location /api/notifications/` → `proxy_pass http://push_gateway_backend;`

El `location =` exacto gana sobre el prefijo. Si el Nginx que atiende el 443 tuviera el bloque, la petición iría a Next.

### 1.1. Hallazgo del servidor

`docker ps` en `kmcero-tv01` **no muestra ningún contenedor Nginx**. Hay:

- `cupet-store1..4` (Next) en los puertos 3000, 3001, 3002 y 3003.
- `cupet-push-gateway` en 8080.
- `cupet-cron`, `umami`, `umami-db`.

Conclusión: el 443 lo atiende un **Nginx instalado en el host** (systemd), no el contenedor `app-service` del repo. El archivo `nginx/nginx.conf` del repo es la fuente, pero el host usa su propia copia en `/etc/nginx/...`.

### 1.2. Diagnóstico en el host

```bash
# ¿Quién escucha el 443?
sudo ss -ltnp | grep ':443 '

# Servicio Nginx del host
sudo systemctl status nginx --no-pager

# Archivos de configuración vivos
sudo nginx -T > /tmp/nginx-live.txt
grep -n "push-token" /tmp/nginx-live.txt
grep -n -A15 "location /api/notifications" /tmp/nginx-live.txt
grep -n "upstream" /tmp/nginx-live.txt
grep -n "server_name" /tmp/nginx-live.txt

# De dónde sale cada archivo incluido
sudo grep -rn "api/notifications" /etc/nginx/
ls -l /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null
```

Si `grep -n "push-token" /tmp/nginx-live.txt` no devuelve nada, el host no tiene el bloque.

### 1.3. Actualizar sin tumbar la página

`nginx -s reload` es **graceful**:

- valida la configuración;
- si es válida, arranca workers nuevos;
- los workers viejos terminan las peticiones en curso;
- no hay caída;
- si la configuración es inválida, el reload falla y sigue la anterior.

Procedimiento:

```bash
# 1) Copia de seguridad del archivo vivo (sustituir la ruta real)
sudo cp /etc/nginx/<archivo-vivo> /etc/nginx/<archivo-vivo>.bak.$(date +%F-%H%M)

# 2) Editar el archivo vivo y añadir el bloque exacto
sudo nano /etc/nginx/<archivo-vivo>
```

Bloque a añadir **dentro del `server { ... }` del 443**, antes del `location /api/notifications/` (aunque el exacto gana igual):

```nginx
# Registro Expo/FCM push token -> Next (NO al gateway SSE)
location = /api/notifications/push-token {
    proxy_pass http://<mismo_upstream_que_use_/api/>;
    proxy_connect_timeout 10s;
    proxy_send_timeout 30s;
    proxy_read_timeout 30s;
}
```

Sustituir `<mismo_upstream_que_use_/api/>` por el mismo destino que el Nginx vivo usa para `/api/` o para Next. Ejemplos:

- `http://127.0.0.1:3000;`
- `http://nextjs;` (si hay un `upstream nextjs { ... }`)
- `http://10.16.10.148:3000;`

Si el archivo vivo usa `include` para cabeceras de proxy, añadir también la misma línea `include` que usen los demás locations.

```bash
# 3) Validar
sudo nginx -t

# 4) Recargar sin downtime
sudo nginx -s reload
```

No usar `systemctl restart nginx` ni `docker compose down` para un cambio de configuración.

### 1.4. Verificación

```bash
# Debe devolver 401 JSON de Next, no 404 del gateway
curl -i -X POST https://www.kmcero.cu/api/notifications/push-token

# Next directo (confirmar que la ruta existe en el build)
curl -i -X POST http://127.0.0.1:3000/api/notifications/push-token
curl -i -X POST http://127.0.0.1:3001/api/notifications/push-token
curl -i -X POST http://127.0.0.1:3002/api/notifications/push-token
curl -i -X POST http://127.0.0.1:3003/api/notifications/push-token

# Gateway directo (confirmar el 404 actual)
curl -i -X POST http://127.0.0.1:8080/api/notifications/push-token

# La ruta SSE debe seguir yendo al gateway
curl -i https://www.kmcero.cu/api/notifications/health
```

Resultado esperado:

- `push-token` por el 443 → **401** `{"ok":false,"error":"No autenticado"}`.
- `push-token` directo a Next → **401**.
- `push-token` directo al gateway → **404** `{"error":"not_found"}` (es el comportamiento actual).
- `/api/notifications/health` → respuesta del gateway.

Si el 443 sigue dando 404 pero el 401 funciona en `127.0.0.1`, hay otra capa delante (balanceador, túnel o proxy) que también debe tener el carve-out.

### 1.5. Nota sobre los upstream

El repo define `nextjs_dev` con tres servidores (`nginx/nginx.conf:48-53`):

- `10.16.10.148:3000`
- `10.16.10.148:3001`
- `10.16.10.148:3002`

Pero el host tiene cuatro contenedores Next en 3000, 3001, 3002 y 3003. Revisar el `upstream` del Nginx vivo y, si hace falta, incluir 3003. No es la causa del 404 actual (el 404 es del gateway), pero conviene alinearlo.

---

## 2. App: activar el registro

### 2.1. Flag en `eas.json`

En `build.preview.env` y `build.production.env` (de `production` hereda `production-apk`):

```json
"EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER": "true"
```

Para desarrollo local, en `.env`:

```bash
EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true
```

`EXPO_PUBLIC_*` se incrusta al empaquetar: no cambia una APK ya instalada. Hay que generar build nuevo (o una OTA que incluya la variable).

### 2.2. Recompilar

```bash
npx eas-cli build -p android --profile production-apk
# o, para Play Store:
npx eas-cli build -p android --profile production
```

La APK debe compilarse **después del commit `62245c8`**, que añadió `google-services.json`. Si la APK instalada es anterior, el binario no lleva Firebase y ninguna OTA lo arregla.

### 2.3. Archivos que ya están bien

- `app.json` → `android.googleServicesFile: "./google-services.json"`.
- `google-services.json` → `project_id: kmcero-app`, `package_name: cu.cupet.isp.kmcerocliente`.
- `app.json` → `extra.eas.projectId` presente.
- `src/lib/notifications/pushChannels.ts` → canal `kmcero-alerts` (HIGH).

---

## 3. Cuenta de servicio FCM V1

Son tres piezas distintas:

| Pieza | Qué es | Dónde vive |
|---|---|---|
| `google-services.json` | Configuración pública de Firebase para Android | Repo de la app |
| Cuenta de servicio FCM V1 | Clave privada para que Expo envíe por FCM | Solo en Expo/EAS |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | Flag del bundle JS | `eas.json` |

### 3.1. Obtener la clave en Firebase

1. `https://console.firebase.google.com`
2. Proyecto **`kmcero-app`**.
3. Engranaje → **Configuración del proyecto**.
4. Pestaña **Cuentas de servicio**.
5. **Firebase Admin SDK** → **Generar nueva clave privada**.
6. Confirmar en el JSON: `"project_id": "kmcero-app"`.

No subir ese JSON al repo, ni a `.env`, ni a `app.json`.

### 3.2. Subirla a Expo por CLI

```bash
cd "C:\Carpeta Principal\Programacion\Tecnomatica\kmcero-app"
npx eas-cli login
npx eas-cli credentials -p android
```

Elegir:

1. Proyecto `@ceaalmeida/kmcero-app`.
2. **Google Service Account**.
3. **Set up a Google Service Account Key for Push Notifications (FCM V1)** / **Upload**.
4. Ruta del JSON.

### 3.3. Subirla por web

1. `https://expo.dev`
2. Cuenta `ceaalmeida`.
3. Proyecto `kmcero-app`.
4. **Project settings → Credentials → Android**.
5. Application identifier `cu.cupet.isp.kmcerocliente`.
6. **FCM V1 service account key → Add/Upload**.

### 3.4. Verificar

- `npx eas-cli credentials -p android` muestra la clave FCM V1.
- Firebase → *Cloud Messaging* → **FCM API (V1)** habilitada.
- El `project_id` de la clave coincide con `google-services.json`.

Si falta esta clave, `getExpoPushTokenAsync()` falla y la card pasa a `error`.

---

## 4. Servidor: variables, migración y envío

### 4.1. Variables (ya definidas)

```bash
ENABLE_EXPO_PUSH_DISPATCH=true
EXPO_ACCESS_TOKEN=<rotar>
```

Leídas en:

- `lib/notifications/expo-push.ts:7-10`
- `lib/notifications/expo-push.ts:13`

**Recrear los contenedores de Next** después de definirlas (no solo reiniciar el proceso).

Verificar en el panel **Dashboard → Seguridad → push-test**:

- `dispatchEnabled: true`
- `accessTokenConfigured: true`

O `GET /api/admin/security/push-test` autenticado (`app/api/admin/security/push-test/route.ts:14`).

Rotar `EXPO_ACCESS_TOKEN` porque fue expuesto en un chat.

### 4.2. Migración de BD

`prisma/migrations/20261213010000_device_push_token/migration.sql`

```bash
npx prisma migrate deploy
```

Verificar:

```sql
SELECT "id", "userId", "provider", "platform", "active", "updatedAt"
FROM "DevicePushToken"
ORDER BY "updatedAt" DESC;
```

Modelo: `prisma/schema.prisma:941`.

### 4.3. Código de envío (ya está)

- `lib/notifications/dispatch.ts:105` → `sendExpoPushForUser()` en cada `dispatchNotification()` personal.
- Tipos remotos (`lib/notifications/expo-push-client.ts:45`):
  `PAYMENT_RECEIVED`, `ORDER_UPDATED`, `ORDER_CREATED`, `SHIPPING_UPDATE`, `CART_EXPIRATION`, `SECURITY_ALERT`, `NEW_MESSAGE`.
- `dispatchBroadcastNotification()` **no** envía push remoto. Las alertas de stock/broadcast no llegarán con la app cerrada sin cambio de código.

### 4.4. Attest / PoP / x-dp

`POST /api/notifications/push-token` exige JWT buyer + PoP + device pass (`app/api/notifications/push-token/route.ts:37-96`).

La app manda `withAuth` y `withDevicePass` (`pushRegistration.ts:218-226`). Si el package/cert oficial no está en la allowlist, el endpoint devuelve 403 y la card queda en `local_only`.

---

## 5. Orden de ejecución y verificación E2E

1. Corregir Nginx del host y confirmar 401 en `push-token`.
2. Confirmar migración `DevicePushToken`.
3. Subir FCM V1 a Expo/EAS.
4. Añadir el flag en `eas.json`.
5. Compilar e instalar la APK nueva.
6. Login → aceptar permiso de notificaciones.
7. Revisar la card en **Cuenta → Configuración → Notificaciones remotas**.
8. Revisar `DevicePushToken` en la BD.
9. Probar envío desde **Dashboard → Seguridad → push-test**.
10. Probar app en foreground, background y cerrada.
11. Revisar logs `[push-token]` y `[expo-push]`.

### Mapa de estados de la card

| Texto | Significado | Qué revisar |
|---|---|---|
| Registro push remoto desactivado en este build | Flag ausente | `eas.json` + rebuild/OTA |
| Permiso de notificaciones no concedido | Permiso denegado | Ajustes Android |
| No se pudo completar el registro push | Excepción al obtener token | FCM V1, red, GMS |
| Token local listo; servidor aún no confirma | Token obtenido, POST falló | Nginx 404/403, auth, BD |
| Dispositivo registrado para notificaciones remotas | Todo bien | — |
| Proveedor: FCM | Android registró el token nativo | `ENABLE_FCM_PUSH_DISPATCH` + cuenta de servicio en el servidor |
| Proveedor: EXPO | iOS registró el token Expo | `EXPO_ACCESS_TOKEN` en el servidor |
| Último fallo: … | Motivo corto del último error de token | Ver el texto (GMS, red, proyecto) |
| Token del teléfono: no obtenido | Token nativo no disponible | GMS, `google-services.json` en el binario |

La línea del token nativo es independiente del registro remoto.

---

## 6. Problemas de código (resueltos en este cambio)

1. ✔ `sseClient.ts`: la notificación local ya usa `trigger: { channelId: 'kmcero-alerts' }` en Android (antes `trigger: null` ignoraba el canal HIGH).
2. ✔ Doble banner SSE/remoto: nuevo módulo `src/lib/notifications/pushDedupe.ts` (ventana de 8 s por `id` de notificación). El handler suprime el duplicado y el SSE no programa si el remoto ya se mostró. Con test `pushDedupe.test.ts`.
3. ✔ `addPushTokenListener`: nuevo `attachPushTokenListener()` en `pushRegistration.ts`, conectado en `AuthContext` mientras hay sesión. Refresca el token nativo y reenvía el registro si aplica.
4. ✔ `getDevicePushTokenAsync` ahora se ejecuta siempre y **antes** del token Expo: el estado real del token nativo se conoce aunque falle el registro remoto (también con el flag apagado).
5. ✔ `pushRegistration.ts`: en Android ya **no** se pide token Expo; se registra el token FCM nativo con `provider: 'FCM'`. En iOS se mantiene `provider: 'EXPO'`.
6. ✔ La card muestra el **proveedor** registrado y el **motivo corto** del último fallo (sin tokens), para no volver a adivinar.
7. ✔ `push-send.ts` / `fcm-push.ts` / `fcm.ts` (API): envío por FCM HTTP v1 con la cuenta de servicio, un token activo por instalación y sin depender de `exp.host`.
8. ✔ `dispatch.ts`: bug real corregido — `Prisma.DbNull` se usaba con `import type`, así que persistir una notificación sin `data` lanzaba y la notificación no se guardaba en PostgreSQL.

---

## 8. Cambio de arquitectura: FCM directo (13/12/2026)

### 8.1. Evidencia medida

| Prueba | Resultado |
|---|---|
| `POST https://exp.host/.../push/send` desde el servidor cubano | **403** HTML de Google: *"Your client does not have permission to get URL ... from this server"* (bloqueo por IP/país, no por token) |
| `GET https://exp.host` desde el teléfono sin VPN | *forbidden* (no el 405 que da Expo) |
| `POST https://exp.host/.../push/send` con `EXPO_ACCESS_TOKEN` desde una red con VPN | **200 OK** → el token es válido |
| `https://fcm.googleapis.com/` desde el servidor | **404** (hay ruta) |
| `POST https://oauth2.googleapis.com/token` desde el servidor | **400** (hay ruta) |
| Token nativo FCM en el teléfono | Se obtuvo **sin VPN** |

Conclusión: `exp.host` no es viable en Cuba, ni desde el móvil ni desde el servidor. FCM directo sí, sin relay en Render ni Vercel.

### 8.2. Qué hace ahora cada parte

- **App Android**: `getDevicePushTokenAsync()` → `POST /api/notifications/push-token` con `provider: 'FCM'`. No llama a `exp.host`.
- **App iOS**: `getExpoPushTokenAsync()` → `provider: 'EXPO'`.
- **API**: `dispatchNotification` → `sendPushForUser` → cada token por su proveedor (`fcm-push.ts` para FCM, `expo-push.ts` para Expo). Se conserva SSE y el panel admin.
- **Panel admin**: el recuento y el envío incluyen `EXPO` y `FCM`; muestra dos badges (FCM / Expo) con su estado de configuración.
- **BD**: al registrar un token se desactivan los demás tokens activos de la misma instalación (evita contar dos veces un teléfono y duplicar banners).

### 8.3. Configuración desde el panel (en caliente)

La cuenta de servicio y el interruptor de envío FCM se configuran desde el panel, sin
tocar variables ni recrear contenedores:

0. **Requisito de despliegue**: aplicar la migración que crea la tabla (`npx prisma migrate deploy`
   o el `db:ready` del despliegue). Sin ella el panel responde 503 al guardar.
1. Abrir **Dashboard → Seguridad → Probar notificaciones**.
2. En **Configuración FCM**, activar el switch **Activar envío FCM**.
3. Pulsar **Seleccionar archivo** y subir el JSON descargado de Firebase
   (**Configuración del proyecto → Cuentas de servicio → Generar nueva clave privada**).
4. Comprobar los badges `FCM: activo` y `Cuenta de servicio: cargada (BD)`, y que
   aparecen el `project_id` y el `client_email`.

- El JSON se guarda en la base de datos y nunca se muestra en la interfaz: el panel solo
  enseña `project_id`, `client_email`, la fuente y la fecha de actualización.
- El panel valida en cliente que el archivo pese menos de 16 KB y que sea JSON; el servidor
  repite la validación.
- **Quitar cuenta de servicio** elimina la copia de la BD tras confirmar en un diálogo. Si
  además hay `FCM_SERVICE_ACCOUNT` en el servidor, ese respaldo sigue activo.
- Los cambios afectan al siguiente envío: no hay que recrear los 4 contenedores Next.

Las variables de entorno quedan como **respaldo inicial** (bootstrap/fallback) para cuando
la BD no tiene configuración guardada:

```bash
ENABLE_FCM_PUSH_DISPATCH=true
FCM_SERVICE_ACCOUNT='{"type":"service_account","project_id":"kmcero-app","private_key":"-----BEGIN PRIVATE KEY-----\n...","client_email":"firebase-adminsdk-fbsvc@kmcero-app.iam.gserviceaccount.com"}'
```

- El JSON va en **una línea** y con **comillas simples** envolviendo el valor.
- Los saltos de línea de `private_key` se escriben como `\n` (literal, dos caracteres).
- Alternativas: `FCM_SERVICE_ACCOUNT_BASE64` (JSON en base64) o `FCM_SERVICE_ACCOUNT_PATH` (archivo montado). La base64 evita problemas de comillas y `\n`.
- `ENABLE_EXPO_PUSH_DISPATCH` y `EXPO_ACCESS_TOKEN` se quedan solo para iOS.

Solo si se usan las variables: recrear los 4 contenedores Next. Verificar sin exponer la clave:

```bash
for c in cupet-store1 cupet-store2 cupet-store3 cupet-store4; do
  echo -n "$c "; docker exec $c sh -c 'printf "fcm_flag=%s key_len=%s\n" "$ENABLE_FCM_PUSH_DISPATCH" "$(printf "%s" "$FCM_SERVICE_ACCOUNT" | wc -c)"'
done
```

Debe salir `fcm_flag=true` y `key_len` > 2000 en los cuatro.

### 8.4. Cómo comprobarlo

1. Instalar la APK nueva, iniciar sesión, aceptar permiso.
2. Card en **Cuenta → Configuración → Notificaciones remotas**: *Dispositivo registrado* + `Proveedor: FCM`.
3. En el panel: badge `FCM: activado · configurado` y el recuento sube.
4. **Probar notificaciones** → respuesta `FCM aceptó el envío…`.
5. Comprobar banner con la app en background y cerrada, **sin VPN**.

---

## 9. Checklist rápido

- [x] Nginx del edge (`10.16.10.150`, contenedor `app-service`, `/root/nginx/nginx.conf`) con `location = /api/notifications/push-token` → `nextjs_dev`.
- [x] `curl -X POST https://www.kmcero.cu/api/notifications/push-token` → 401 JSON de Next.
- [x] Migración `DevicePushToken` aplicada (`prisma migrate status` → *schema is up to date*, 93 migraciones).
- [x] FCM V1 subida a Expo/EAS (Project ID `kmcero-app`, cliente `firebase-adminsdk-fbsvc@...`).
- [x] `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true` en `eas.json` (`preview` y `production`; `production-apk` hereda).
- [x] Código FCM directo (app Android `provider: 'FCM'`, API `fcm-push.ts` + `push-send.ts`, panel con ambos proveedores).
- [x] Panel con configuración FCM en caliente: interruptor y subida del JSON de la cuenta de servicio (tabla `FcmSetting`).
- [ ] Aplicar la migración `20261213120000_fcm_settings` en la BD del servidor (`npx prisma migrate deploy`).
- [ ] Configurar FCM desde el panel (activar **Activar envío FCM** + subir el JSON de la cuenta de servicio) y comprobar los badges `FCM: activo` y `Cuenta de servicio: cargada (BD)`.
- [ ] `ENABLE_FCM_PUSH_DISPATCH=true` + `FCM_SERVICE_ACCOUNT` en el servidor y recrear contenedores (solo como respaldo si no se usa el panel).
- [ ] APK nueva instalada en teléfono con GMS.
- [ ] Card en `registered` con `Proveedor: FCM`.
- [ ] Fila en `DevicePushToken` con `provider=FCM`, `active=true`.
- [ ] Prueba desde el panel admin recibida en background.
- [ ] Prueba con app cerrada.
- [ ] Rotado `EXPO_ACCESS_TOKEN` (quedó expuesto en el chat; solo afecta a iOS).
- [ ] Verificar `ENABLE_EXPO_PUSH_DISPATCH`/`EXPO_ACCESS_TOKEN` dentro de los 4 contenedores Next (`docker exec cupet-storeN printenv`).
