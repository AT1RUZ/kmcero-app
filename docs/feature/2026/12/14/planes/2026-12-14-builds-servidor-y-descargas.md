> Copia de planificación del 14 de diciembre de 2026. Alcance vigente: builds, OTA y distribución de APK en Expo/EAS. La compilación y el alojamiento de APK en servidor propio siguen aparcados. Las ramas de trabajo son `kmcero-app: dev_zurita` y `tienda-virutal: dev-zurita`. Las instrucciones históricas de organización de archivos se sustituyen por la convención de [documentación](../../../../../README.md).

> **ESTADO: APARCADO (2026-12-14). No implementar ahora.**
> Por ahora el build y la distribución **se quedan en Expo (EAS)**, que el dueño confirmó que
> deja descargar OTA y APK **sin VPN**. Este documento queda como diseño de referencia para
> cuando el repo se mueva a `versiones.isp.cupet.cu` y se quiera bajar la APK desde el servidor propio.
> El plan vigente es **`2026-12-14-descargas-desde-expo.md`**.

---

# Plan 2 — Builds en servidor propio + endpoint de descarga (500 KB/s) + descarga in-app

Fecha: 2026-12-14
Complementa: `2026-12-14-suscripciones-stock-ota-versiones-navbar.md` (allí quedan suscripciones de stock, navbar y aviso de releases).
Alcance de ESTE plan (aparcado): **compilar la APK en el servidor de ustedes, publicarla y servirla**.
La descarga in-app con pausa/reanudación y reintentos **sí se implementa**, pero está descrita en el plan vigente
(`2026-12-14-descargas-desde-expo.md` §6), no aquí.

---

## 1. Decisiones cerradas

| Tema | Decisión |
| --- | --- |
| Build | Se compila en el **servidor propio** (`versiones.isp.cupet.cu` + host de build), **no** en EAS Build |
| EAS | Se mantiene para **OTA (`eas update`, canales)**: los bundles OTA siguen saliendo por Expo |
| Distribución de APK | Endpoint propio en la web, **limitado a 500 KB/s por conexión** |
| Descarga en la app | **Dentro de la app**, sin fallback al navegador, con **pausa/play, barra de progreso, reanudación y reintentos** |
| Publicación | Una build se publica **solo cuando se rellenan sus 6 características** (highlights) |
| Suscripción de stock | Solo desde la **APK** (rechazo de clientes web/oficiales no verificados) — ver Plan 1 §D |
| Broadcast de stock | Se **sustituye** por suscripciones por producto — ver Plan 1 §D |
| Método de trabajo | **Este chat es coordinador** y reparte el trabajo en subagentes en paralelo (§9) |

---

## 2. Arquitectura objetivo

```
[PC dev] --git push--> [versiones.isp.cupet.cu]  (repo espejo)
                              |
                              | webhook o `./scripts/build-android.sh`
                              v
                    [host de build: docker android]
                      prebuild + gradle assembleRelease
                      (keystore de firma oficial, misma que el APK instalado)
                              |
                              v
                    /srv/kmcero-releases/kmcero-<ver>-<code>.apk   (host)
                              |  volumen :ro
                              v
        [app-service (nginx)]  location /descargas/app/
                               limit_rate 500k; limit_rate_after 1m;
                               sendfile on; Accept-Ranges (resume)
                              ^
                              | HTTPS
        [Next (tienda-virutal)]  GET /api/app/version  (metadatos, 6 highlights)
                                 GET /api/app/releases  (histórico, opcional)
                              ^
                              | JSON + descarga directa del APK
        [kmcero-app]  Descarga in-app: pause/resume/reintentos + sha256 + instalador
                      OTA: sigue contra Expo (u.expo.dev), sin cambios
```

**Punto clave de recursos:** los bytes del APK **no pasan por Next**. Los sirve nginx como archivo estático con `limit_rate`, así el contenedor de la página no gasta CPU/RAM ni conexiones de Node.

---

## 3. Fase 1 — Toolchain de build en el servidor

### 3.1 Requisitos del host

| Recurso | Mínimo | Recomendado |
| --- | --- | --- |
| CPU | 2 vCPU | 4 vCPU |
| RAM | 6 GB | 8 GB |
| Disco libre | 10 GB | 15 GB (imagen + SDK + caché Gradle) |
| Docker | 20+ | 24+ |

Primera compilación: ~10–20 min (descarga SDK/Gradle). Siguientes: 3–6 min con caché.

### 3.2 Imagen de build (`docker/android-build.Dockerfile`)

- Base `eclipse-temurin:17-jdk` (verificar con el AGP que genere `expo prebuild` para el SDK 58; si pide 21, usar `temurin:21-jdk`).
- `cmdline-tools` + `sdkmanager --licenses`, `platforms;android-35`, `build-tools;35.0.0`, `platform-tools`.
- Node 22 + pnpm 9 (misma versión que `dockerfile` del backend).
- `GRADLE_USER_HOME` en volumen persistente (`gradle-cache`) para no rebajar todo cada build.
- `ANDROID_HOME`/`ANDROID_SDK_ROOT` exportados.
- Sin secretos dentro de la imagen.

### 3.3 Firma

- **Obligatorio**: reutilizar el keystore con el que está firmado el APK instalado (`cu.cupet.isp.kmcerocliente`). Si cambia la firma, Android rechaza la actualización (`INSTALL_FAILED_UPDATE_INCOMPATIBLE`) y el `certSha256` de `AppBuild` deja de coincidir.
- Exportar desde EAS una sola vez: `eas credentials --platform android` → *Download credentials* (keystore + alias + contraseñas).
- Guardar fuera del repo: `/etc/kmcero/keystore.properties` (modo 600) con `storeFile`, `storePassword`, `keyAlias`, `keyPassword`; el keystore en `/etc/kmcero/kmcero-release.keystore`.
- `scripts/android-release-signing.mjs` (post-prebuild) escribe `android/keystore.properties` y parchea `android/app/build.gradle` para usar `signingConfigs.release`. No se versiona ningún secreto.

---

## 4. Fase 2 — Script de build (`scripts/build-android.sh` + `scripts/build-android.mjs`)

### 4.1 Flujo

1. Precondiciones: `ANDROID_HOME`, keystore legible, `node`/`pnpm`, sin cambios sin commitear (`git status --porcelain` vacío salvo `--allow-dirty`).
2. `pnpm install --frozen-lockfile`.
3. Sobre una copia temporal de `app.json`: fijar `expo.version` (versionName) y `android.versionCode` recibidos por parámetro (`--version-name 1.2.0 --version-code 16`).
4. `npx expo prebuild --platform android --clean --no-install` → ejecuta los plugins del proyecto (`withSecurityNetworkConfig`, `withSslPinning`, `withBootstrapHmac`, `expo-build-properties`, `kmcero-keystore`).
5. Verificar que las env del perfil `production-apk` estén presentes (TLS pins, `EXPO_PUBLIC_API_BASE_URL`, `EXPO_PUBLIC_APP_CHANNEL=production-apk`, `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER=true`). Faltante ⇒ abortar con mensaje claro.
6. `./gradlew assembleRelease --no-daemon -PversionCode=… -PversionName=…`.
7. Salida: `android/app/build/outputs/apk/release/app-release.apk` → copiar a `release/kmcero-<versionName>-<versionCode>.apk`.
8. `sha256sum` y tamaño; escribir `release/kmcero-<ver>-<code>.json` con metadatos.
9. Publicar: mover a la carpeta servida por nginx y registrar la release (§5).

### 4.2 Uso

```bash
./scripts/build-android.sh --version-name 1.2.0 --version-code 16 \
  --force-update=false --min-supported 14
```

- `--dry-run` (prebuild sin gradle), `--allow-dirty`, `--no-publish`.
- Código de salida ≠ 0 y log a `release/build-<timestamp>.log` si falla.
- Comparar `certSha256` del APK resultante con el registrado; **si difiere, abortar** antes de publicar.

### 4.3 Repo espejo en `versiones.isp.cupet.cu`

- Crear repo bare; `git remote add versiones https://versiones.isp.cupet.cu/...`.
- Push de `master` y tags `v*`.
- Opcional Fase 7: webhook (Gitea/GitLab) → `systemd` unit que ejecuta el script en un tag `v*`, y publica solo si el build sale verde.

---

## 5. Fase 3 — Metadatos y publicación con 6 características

### 5.1 Datos (backend `tienda-virutal`)

`AppBuild` (ampliación, ver Plan 1 §A1) + campos de release:

```prisma
releaseHighlights String[] @default([])  // exactamente 6 al publicar
apkFileName       String?
apkSizeBytes      Int?
apkSha256         String?
minSupportedCode  Int?
forceUpdate       Boolean @default(false)
publishedAt       DateTime?
notifySentAt      DateTime?
```

### 5.2 Regla de publicación

`POST /api/admin/security/app-builds/[id]/publish`:

- Rechaza (`400`) si `releaseHighlights.length !== 6` o alguna vacía (>3 caracteres útiles).
- Rechaza si falta `apkSha256`, `apkSizeBytes` o el archivo no existe en el directorio servido.
- Al publicar: `publishedAt = now()`, deja anteriores en `status = DRAINING` (siguen descargables, no se anuncian), y dispara el aviso (§6).

### 5.3 Panel

`security-app-builds-tab.tsx`: formulario con **6 inputs obligatorios** (“Característica 1…6”), nombre de versión, `versionCode`, `minSupportedCode`, `forceUpdate`, y el resultado del script (`sha256`, tamaño) que llega por `POST`. Botón **Publicar** deshabilitado hasta que las 6 estén completas.

---

## 6. Fase 4 — Endpoint de descarga con límite de 500 KB/s

### 6.1 Nginx (contenedor `app-service`)

Volumen nuevo en `docker-compose-nginx.yml`:

```yaml
volumes:
  - /srv/kmcero-releases:/usr/share/nginx/html/descargas/app:ro
```

`nginx/nginx.conf`:

```nginx
location /descargas/app/ {
    alias /usr/share/nginx/html/descargas/app/;
    autoindex off;
    sendfile on;
    tcp_nopush on;
    limit_rate_after 1m;   # primer MB a velocidad normal (arranque rápido)
    limit_rate 500k;       # 500 KB/s por conexión desde ahí
    limit_conn perip 2;    # máx. 2 descargas simultáneas por IP
    add_header Accept-Ranges bytes always;
    add_header Cache-Control "public, max-age=300";
    types { application/vnd.android.package-archive apk; }
    default_type application/vnd.android.package-archive;
    add_header Content-Disposition "attachment" always;
}
```

- `limit_conn_zone $binary_remote_addr zone=perip:10m;` en el contexto `http`.
- Los **range requests** (reanudar) funcionan de fábrica con estáticos; el `limit_rate` se aplica por conexión, así que una reanudación sigue limitada.
- 40 MB a 500 KB/s ≈ 80 s. Es el precio de proteger el contenedor; el primer MB sale rápido para que el sistema operativo/navegador no aborte.

### 6.2 `GET /api/app/version` (Next, solo JSON pequeño)

Respuesta (la app ya la parsea):

```json
{
  "minVersionCode": 14,
  "latestVersionCode": 16,
  "latestVersionName": "1.2.0",
  "forceUpdate": false,
  "updateUrl": "https://www.kmcero.cu/descargas/app/kmcero-1.2.0-16.apk",
  "apkSizeBytes": 41943040,
  "apkSha256": "…",
  "highlights": ["…", "…", "…", "…", "…", "…"],
  "publishedAt": "2026-12-14T12:00:00.000Z"
}
```

- Lee la última `AppBuild` publicada del `packageId`/`channel`.
- `Cache-Control: public, max-age=60`.
- 404 si no hay publicación (la app hace fail-open).
- `GET /api/app/releases` (opcional): últimas N con highlights, para “novedades”.

### 6.3 Retención

- Mantener las **3 últimas** APK en `/srv/kmcero-releases`; cron semanal borra el resto (nunca la publicada ni la `minSupportedCode`).
- `du -h` en el panel de admin para ver consumo.

---

## 7. Fase 5 — Descarga dentro de la app (sin navegador)

### 7.1 Módulo `src/lib/updates/apkDownload.ts` (nuevo)

Usa `expo-file-system` (ya en deps) con `createDownloadResumable`:

- `start({ url, sha256, totalBytes })` → descarga a `documentDirectory/apk/kmcero-<code>.apk`.
- Progreso: `progress.totalBytesWritten / totalBytesExpectedToWrite` (real, no estimado).
- **Pausa/reanudación**: `pauseAsync()` + `savable()`; guardar `savable` en `AsyncStorage` (clave `kmcero.apk.download`) para **reanudar tras cerrar la app**.
- **Reintentos**: hasta 5, backoff exponencial (2 s, 4 s, 8 s, 16 s, 32 s) con `resumeData`; solo se reinicia de cero si el servidor responde 416 (rango inválido) o el archivo local no existe.
- Verificación `sha256` (expo-crypto) antes de instalar; si no coincide, borrar y reintentar desde 0 una vez.
- Sin `Linking.openURL` como fallback: si todo falla, se muestra error con “Reintentar” y se mantiene el `savable` para el próximo intento.
- Cancelar: `cancelAsync()` + borrar `savable` y archivo.

### 7.2 UI en `UpdatesPanel`

- Botón **Descargar** (se habilita solo con `latestVersionCode > APP_VERSION_CODE`).
- Controles **Play / Pausa** (reemplazan el play/pausa de OTA en esa fase) + **barra de progreso** con `%`, MB descargados/total y estado (`descargando`, `en pausa`, `reintentando 2/5`, `verificando`, `instalando`).
- Al terminar: `GET` del `contentUri` (`getContentUriAsync`) + `IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: contentUri, type: 'application/vnd.android.package-archive', flags: 1 })`.
- Si el SO pide permiso de instalar apps desconocidas, mensaje con instrucción y botón “Abrir ajustes” (`Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES`).

### 7.3 Requisito nativo (importante)

- `REQUEST_INSTALL_PACKAGES` **debe** ir en el manifiesto → `app.json` → `android.permissions: ["android.permission.REQUEST_INSTALL_PACKAGES"]`.
- Eso **no se puede añadir por OTA**: la descarga con pausa/reanudación y progreso sí es JS (OTA-able), pero **instalar** requiere la próxima APK compilada en el servidor. Secuencia obligatoria: primero sale la APK con el permiso, y desde ahí ya funciona el flujo completo.
- Mientras esa APK no esté instalada, la UI muestra la nota “actualiza a la 1.2.0+ para descargar dentro de la app” y deja el enlace al APK (no abre navegador automáticamente).
- Alternativa sin permiso (solo si se decide evitar el rebuild): `expo-sharing` del APK descargado. Peor UX; no recomendada.

### 7.4 Espacio y limpieza

- Borrar APKs antiguos de `documentDirectory/apk` al terminar la instalación o tras 7 días.
- Verificar espacio libre antes de descargar (`tamaño × 2.2`).

---

## 8. Fase 6 — Aviso al publicar

- `POST /publish` (o el script, vía API con token de servicio) llama `announceAppRelease(buildId)`.
- Push a todos los `DevicePushToken` activos en lotes de 500 (FCM; Expo solo iOS), idempotente por `notifySentAt`.
- Texto con la versión y las 6 características resumidas; `data: { kind:'app-update', latestVersionCode, updateUrl }`.
- Deep link: abre **Configuración → Actualizaciones** con el botón de descarga ya habilitado.
- Sin crear filas `Notification` por usuario: el “hay una nueva versión” también se pinta comparando `/api/app/version` con la instalada.

---

## 9. Orquestación: este chat como coordinador + subagentes en paralelo

### 9.1 Regla general

- **Este chat (coordinador)**: define contratos, reparte tareas, revisa, integra y ejecuta pruebas finales. **No** implementa streams completos.
- **Subagentes**: uno por stream, con **propiedad exclusiva de archivos** y su propia rama. Se lanzan en paralelo (hasta 4 a la vez para evitar conflictos de merge y contención en Windows).
- Cada subagente: implementa, corre sus tests, deja el resumen de archivos tocados y **no** toca archivos de otro stream.

### 9.2 Contratos primero (barrera W0, en serie)

Antes de paralelizar, el coordinador congela:

1. `schema.prisma` (campos nuevos de `AppBuild`, `ProductStockSubscription`, enum, `PendingStockAlert`).
2. JSON de `/api/app/version` y `/api/app/releases`.
3. SDL GraphQL (mutations/query de suscripción).
4. Nombres de claves i18n nuevas (`es.ts`/`en.ts`) — lista completa.

Con eso congelado, ningún subagente necesita editar archivos compartidos.

### 9.3 Oleadas

| Oleada | Streams en paralelo | Archivos propietario |
| --- | --- | --- |
| W0 (serie, coordinador) | contratos + migraciones vacías | `schema.prisma`, `typeDefs.ts` (solo bloque nuevo), `i18n` (solo claves) |
| W1a | `build-server`: Dockerfile, `scripts/build-android.*`, signing post-prebuild | `docker/android-build.Dockerfile`, `scripts/build-android.*`, `scripts/android-release-signing.mjs` |
| W1b | `download-nginx`: volumen, `limit_rate`, docs de despliegue | `docker-compose-nginx.yml`, `nginx/nginx.conf`, `docs/ops/descargas.md` |
| W1c | `release-api`: `/api/app/version`, `/api/app/releases`, publish con 6 highlights | `app/api/app/**`, `lib/app-release/**`, `app/api/admin/security/app-builds/**` |
| W1d | `stock-backend`: suscripciones + hooks + cron | `lib/stock/**`, nuevos `lib/notifications/stock-*.ts`, resolver `product.ts` (secciones nuevas) |
| W2a | `app-download`: `apkDownload.ts` + UI pausa/progreso + intent | `src/lib/updates/apkDownload.ts`, `UpdatesPanel.tsx` |
| W2b | `app-subscriptions`: botón “Avísame”, inbox, API | `ProductModal.tsx`, `src/api/shop.ts`, `NotificationsInboxModal.tsx` |
| W2c | `app-navbar`: hide-on-scroll | `BottomPill.tsx`, `TabBarVisibility.tsx`, 3 pantallas |
| W3 | `integración`: merge ordenado, `tsc`, jest, prueba en dispositivo, migraciones | — (coordinador) |

### 9.4 Reglas de integración

- Ramas: `feat/build-server`, `feat/download-endpoint`, `feat/release-api`, `feat/stock-subscriptions`, `feat/app-download`, `feat/app-subscriptions`, `feat/navbar-hide`.
- El coordinador mergea en orden de dependencia: contratos → backend → app.
- Prohibido en subagentes: `package.json`, `pnpm-lock.yaml`, `app.json`, `typeDefs.ts`, `i18n/*`, `App.tsx` (los toca solo el coordinador en W0/W3).
- Cada subagente entrega: diff resumido, tests ejecutados y cualquier decisión que haya tenido que tomar.

### 9.5 Criterio de “hecho” por stream

- Tests nuevos verdes y `tsc` sin errores nuevos (los 18 preexistentes de `kmcero-app` no cuentan).
- Sin secretos ni rutas absolutas del host en el repo.
- Documentado el paso manual (keystore, volumen, webhook) en `docs/ops/`.

---

## 10. Qué va por OTA y qué exige APK nueva

| Cambio | OTA | APK nueva |
| --- | --- | --- |
| `/api/app/version`, publish con 6 highlights, aviso push | — | — |
| Script/build en servidor, nginx, límite 500 KB/s | — | — |
| UI de descarga, pausa/progreso/reintentos (JS) | ✅ | |
| **Instalador del APK** (`REQUEST_INSTALL_PACKAGES`) | | ✅ (una vez) |
| Suscripciones de stock (UI) | ✅ | |
| Navbar hide-on-scroll | ✅ | |

---

## 11. Tests y aceptación

**Build**
- [ ] Build limpio en el host produce APK; `sha256` coincide con el publicado.
- [ ] `certSha256` del APK nuevo == registrado en `AppBuild` (si no, el script aborta).
- [ ] Instalar sobre la versión anterior funciona (misma firma, `versionCode` mayor).

**Descarga**
- [ ] `curl -I` del APK: 200, `Content-Length`, `Accept-Ranges: bytes`, `Content-Type` correcto.
- [ ] `curl --limit-rate` mide ~500 KB/s sostenidos tras el primer MB.
- [ ] `Range: bytes=…` devuelve 206 y el archivo se reanuda.
- [ ] Dos descargas simultáneas desde la misma IP: la segunda es rechazada por `limit_conn`.
- [ ] Carga con Node/Next en reposo: el contenedor de la página no sube CPU durante una descarga.

**App**
- [ ] Descarga completa con barra de progreso real (% y MB).
- [ ] Pausa → reanudar sin reiniciar bytes.
- [ ] Cerrar la app a mitad → al volver, reanuda desde `savable`.
- [ ] Cortar red 5 s → reintenta y continúa; nunca abre el navegador.
- [ ] `sha256` distinto → borra y reintenta una vez; si falla, error con “Reintentar”.
- [ ] Instalador abre con el `content://` correcto.

**Publicación**
- [ ] Publicar con 5 características → 400 con mensaje claro.
- [ ] Publicar con 6 → APK descargable + push enviado una sola vez.
- [ ] Reintentar publicar → no duplica el aviso.

---

## 12. Riesgos

1. **Firma distinta** → nadie puede actualizar. Mitigación: exportar el keystore de EAS y verificar `certSha256` en el script (bloqueante).
2. **Host de build sin recursos** (RAM < 6 GB) → OOM en Gradle. Mitigación: medir con `--dry-run`+`assembleDebug` antes; si no alcanza, host de build aparte.
3. **`u.expo.dev` inalcanzable desde Cuba** → la OTA de Expo no llegaría aunque el build sea local. Se mantiene Expo por decisión del dueño; verificar en dispositivo y, si falla, reevaluar OTA autohospedada (fuera de este plan).
4. **500 KB/s para todos** → 40 MB ≈ 80 s. Mitigación: `limit_rate_after 1m`, reintentos/reanudación y aviso de tamaño en la UI. Si se necesita más, subir a 1 MB/s solo para `/descargas/app/`.
5. **`REQUEST_INSTALL_PACKAGES` exige rebuild** → la primera vez hay que instalar a mano; después ya funciona in-app.
6. **Primer build local ≠ build de EAS** → `google-services.json`, plugins y env deben estar igual. Mitigación: comparar `versionCode`, permisos y `certSha256` contra la APK actual antes de publicar.
7. **Repo espejo**: si se publica desde un tag, garantizar que el tag corresponde al commit construido (el script guarda `git rev-parse HEAD` en los metadatos).

---

## 13. Estimación

| Fase | Est. |
| --- | --- |
| 1 Toolchain + Docker | 1–2 d |
| 2 Script de build + firma | 1,5–2 d |
| 3 Metadatos + publicación 6 highlights | 1–1,5 d |
| 4 Endpoint + nginx 500 KB/s | 1 d |
| 5 Descarga in-app (pausa/reanudación/reintentos/instalador) | 2–3 d |
| 6 Aviso al publicar | 1 d |
| 7 Repo espejo + retención | 0,5–1 d |
| QA en dispositivo + servidor | 1–2 d |

**Total: 9–13 días** con 3–4 subagentes en paralelo (≈ 40% menos que en serie).
