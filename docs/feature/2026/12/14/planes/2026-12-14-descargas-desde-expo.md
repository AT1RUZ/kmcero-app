> Copia de planificación del 14 de diciembre de 2026. Alcance vigente: builds, OTA y distribución de APK en Expo/EAS. La compilación y el alojamiento de APK en servidor propio siguen aparcados. Las ramas de trabajo son `kmcero-app: dev_zurita` y `tienda-virutal: dev-zurita`. Las instrucciones históricas de organización de archivos se sustituyen por la convención de [documentación](../../../../../README.md).

# Plan 2 — Descarga de versiones (APK/OTA) desde Expo + descarga dentro de la app

Fecha: 2026-12-14 (rev. 2)
Complementa: `2026-12-14-suscripciones-stock-ota-versiones-navbar.md`.
Alcance de ESTE plan: **publicar la versión, exponerla y descargarla dentro de la app**. El build propio en el servidor queda **aparcado** (§9).

---

## 1. Decisiones

| Tema | Decisión |
| --- | --- |
| Build y OTA | **Se quedan en Expo (EAS)**. Verificado por el dueño: OTA y APK se descargan desde Expo **sin VPN** |
| Build en servidor propio + límite 500 KB/s | **Aparcado**. Solo queda diseñado, no se implementa (§9) |
| Endpoint de descarga | `GET /api/app/download` → **redirección** al artefacto de Expo (0 bytes por el contenedor) |
| Descarga en la app | **Dentro de la app**, sin fallback al navegador: pausa/play, barra de progreso real, reanudación y reintentos |
| Publicación | Manual, **habilitada solo al cargar las 6 características** de la versión |
| Aviso | Push a todos los dispositivos al publicar (idempotente) |
| Método de trabajo | **Este chat es coordinador** y reparte en subagentes en paralelo (§8) |

### Corrección importante de diagnóstico

La conclusión anterior “`u.expo.dev` puede estar bloqueado desde Cuba” era una **extrapolación errónea** del 403 de `exp.host`:

- `exp.host` es la **API de envío de push** de Expo, y Google la bloquea por IP/país (documentado en `docs/feature/2026/12/13/guias/v0.3.0/08-plan-activacion-push-remoto.md`).
- `u.expo.dev` (OTA) y el CDN de artefactos de EAS son otra infraestructura y **sí responden desde Cuba**.

Por eso la OTA se mantiene en Expo y el plan elimina ese riesgo.

---

## 2. Arquitectura

```
[PC dev]  eas build -p android --profile production-apk      → APK en EAS + artifactUrl
          eas update --channel production-apk                → OTA en Expo
                 |
                 | scripts/publish-expo-release.mjs (6 highlights)
                 v
    [Next tienda-virutal]
      POST /api/admin/security/app-builds/[id]/publish   (guarda versión + URL + 6 features)
      GET  /api/app/version        → JSON con updateUrl firmada vigente
      GET  /api/app/download?code=N→ 302 al artefacto de Expo (sin tocar bytes)
                 |
                 v
    [kmcero-app]  Descarga in-app desde el CDN de Expo
                  pause/resume/reintentos + sha256 + instalador
```

**Punto clave:** los bytes salen del CDN de Expo, no de `www.kmcero.cu`. El contenedor de la página solo sirve JSON y una redirección.

---

## 3. Fase 1 — Registro de la versión desde Expo

### 3.1 Datos (`AppBuild`, backend `tienda-virutal`)

```prisma
model AppBuild {
  // ...campos actuales (packageId, certSha256, versionCode, channel, status)
  versionName        String?
  easBuildId         String?   // id del build en EAS
  apkUrl             String?   @db.Text
  apkUrlExpiresAt    DateTime? // si el artefacto es URL firmada
  apkSizeBytes       Int?
  apkSha256          String?
  releaseHighlights  String[]  @default([])  // exactamente 6 al publicar
  minSupportedCode   Int?
  forceUpdate        Boolean   @default(false)
  publishedAt        DateTime?
  notifySentAt       DateTime?
}
```

Migración aditiva (solo columnas nullable / default vacío).

### 3.2 Script `scripts/publish-expo-release.mjs` (en `kmcero-app`, PC del dev)

1. Toma el build de EAS: `eas build:list --platform android --limit 1 --json --non-interactive --profile production-apk` (o recibe `--build-id`).
2. Extrae `id`, `appVersion`, `appBuildVersion` (versionCode), `artifacts.buildUrl`, `initiatingActor`, `completedAt`.
3. Calcula `sha256` y tamaño real del artefacto: descarga `artifacts.buildUrl` (URL firmada) o usa la CLI de EAS que corresponda a la versión instalada. (Opcional: solo si se quiere verificación de integridad fuerte.)
4. Pide las **6 características** (`--feature "…"` ×6) y **falla** si no son exactamente 6.
5. `POST` autenticado al backend con `{ easBuildId, versionCode, versionName, apkUrl, apkSizeBytes, apkSha256, highlights[6], forceUpdate, minSupportedCode }`.
6. Imprime la URL pública resultante para pegarla en la web.

> Si `artifacts.buildUrl` caduca, el backend la refresca en cada `GET /api/app/version` (o el script se vuelve a ejecutar). Ver §5.2.

### 3.3 Panel admin

`security-app-builds-tab.tsx`:
- Lista de builds con `versionCode`, `versionName`, estado, `publishedAt` y enlace “Descargar”.
- Formulario de publicación con **6 inputs obligatorios**; el botón **Publicar** está deshabilitado hasta que las 6 estén completas (>3 caracteres cada una).
- Botón **“Sincronizar desde Expo”** (llama al backend, que consulta EAS y refresca URL/sha256) para no depender de ejecutar el script.

---

## 4. Fase 2 — Endpoints públicos

### 4.1 `GET /api/app/version`

```json
{
  "minVersionCode": 14,
  "latestVersionCode": 16,
  "latestVersionName": "1.2.0",
  "forceUpdate": false,
  "updateUrl": "https://www.kmcero.cu/api/app/download?code=16",
  "apkSizeBytes": 41943040,
  "apkSha256": "…",
  "highlights": ["…","…","…","…","…","…"],
  "publishedAt": "2026-12-14T12:00:00.000Z"
}
```

- Última `AppBuild` con `publishedAt != null` del `packageId` (+ `channel` si aplica).
- `Cache-Control: public, max-age=60`; 404 si no hay publicación (la app hace fail-open).

### 4.2 `GET /api/app/download?code=N`

- `302` a la URL vigente del artefacto (`apkUrl` o refrescada desde EAS).
- `Cache-Control: no-store` (la URL destino es firmada).
- Si el artefacto caducó y no se puede refrescar → `503` con JSON `{ error: 'artifact_unavailable' }`.
- **No** streamea bytes: el APK lo sirve Expo.

### 4.3 Refresco del artefacto

- Si `apkUrlExpiresAt` está cerca (< 1 h) o el `HEAD` al artefacto devuelve 403/404, consultar la API de EAS con `EXPO_TOKEN` (servidor) y actualizar `apkUrl`/`apkUrlExpiresAt`.
- **A verificar en implementación**: forma exacta de la consulta (GraphQL `Build.artifacts.buildUrl` vía `api.expo.dev` con token, o `eas build:list` desde un job). El plan deja el punto aislado en `lib/app-release/expo-artifact.ts` para que el resto no dependa de ese detalle.
- Si el servidor no alcanza `api.expo.dev`, el refresco se hace desde el PC con el script (§3.2) y el endpoint solo redirige a lo guardado.

---

## 5. Fase 3 — Publicación con 6 características + aviso

### 5.1 Reglas

`POST /api/admin/security/app-builds/[id]/publish`:
- `400` si `releaseHighlights.length !== 6` o hay vacías.
- `400` si falta `apkUrl`, `apkSizeBytes` o `apkSha256`.
- Al publicar: `publishedAt = now()`, builds anteriores → `status = DRAINING`, y `announceAppRelease(buildId)`.

### 5.2 Aviso (push a todos)

- `lib/notifications/app-release-announcement.ts`: idempotente por `notifySentAt`, lotes de 500 sobre `DevicePushToken` activos (FCM; Expo para iOS).
- `type: SYSTEM`, `data: { kind:'app-update', latestVersionCode }` → al tocar, abre **Configuración → Actualizaciones** con el botón habilitado.
- Sin crear filas `Notification` por usuario (evita miles de filas); el “hay versión nueva” se pinta comparando `/api/app/version` con la instalada.

---

## 6. Fase 4 — Descarga dentro de la app

### 6.1 `src/lib/updates/apkDownload.ts` (nuevo)

Con `expo-file-system` (ya en deps), `createDownloadResumable`:

- Progreso real: `totalBytesWritten / totalBytesExpectedToWrite` (% + MB).
- **Pausa/reanudación**: `pauseAsync()` + `savable()` guardado en `AsyncStorage` → reanuda **incluso tras cerrar la app**.
- **Reintentos**: 5 con backoff (2/4/8/16/32 s), reusando `resumeData`.
- **URL firmada caducada** (403/404): reconsultar `/api/app/version` y reanudar con la URL nueva, sin perder bytes.
- Verificación `sha256` antes de instalar; si difiere, borrar y reintentar 1 vez.
- **Nunca** `Linking.openURL`: si falla, error con “Reintentar” y el `savable` se conserva.
- Limpieza: borrar APKs viejos y verificar espacio (`tamaño × 2.2`).

### 6.2 UI (`UpdatesPanel`)

```
[Buscar actualizaciones]
   ↓ aplicando OTAs pendientes (bucle check→fetch, % y MB)
   ↓ «OTA aplicada» → Reiniciar
   ↓ consultando versión…
      ├─ al día → «Estás al día»
      └─ APK nueva → «1.2.0 disponible» + las 6 características + [Descargar]
                        ↓ descargando % · MB · pausa/play
                        ↓ verificando → instalando
```

- Botón Descargar habilitado solo si `latestVersionCode > APP_VERSION_CODE` y hay `updateUrl`.
- Estados visibles: `descargando`, `en pausa`, `reintentando 2/5`, `verificando`, `instalando`, `error`.
- Errores de OTA con causa real (red, canal, 403), no el genérico actual.

### 6.3 OTA silenciosa en el login

- Tras `login()` OK: `applyAllPendingOtas()` con timeout de 6 s → overlay “Actualizando la app…” → `reloadAsync()`.
- Guardas: una vez por sesión, no en web, no en resume; si falla, continuar sin bloquear.

### 6.4 Requisito nativo (una sola vez)

- `REQUEST_INSTALL_PACKAGES` en `app.json` → `android.permissions`. La próxima APK de EAS lo lleva.
- Descargar/pausar/reanudar es JS (**OTA-able**); **instalar** requiere esa APK.
- Mientras no esté instalada: nota “actualiza a 1.2.0+ para descargar dentro de la app”. Sin abrir navegador.

---

## 7. Pruebas y aceptación

**Backend**
- [ ] Publicar con 5 características → 400 claro.
- [ ] Publicar con 6 → `/api/app/version` refleja versión y highlights.
- [ ] `curl -I /api/app/download?code=N` → 302 a Expo, sin tráfico de bytes por Next.
- [ ] URL caducada → refresco o 503 controlado (nunca 500 genérico).

**App**
- [ ] Descarga con % y MB reales.
- [ ] Pausa → reanudar sin reiniciar.
- [ ] Cerrar la app a mitad → reanuda.
- [ ] Cortar red 5 s → reintenta; nunca abre navegador.
- [ ] `sha256` distinto → reintento único y error claro.
- [ ] Instalador abre con `content://`.
- [ ] OTA en login aplica y reinicia.

**Aviso**
- [ ] Push llega con app cerrada; al tocar abre Actualizaciones.
- [ ] Republicar no duplica el aviso.

---

## 8. Orquestación: coordinador + subagentes en paralelo

### 8.1 Regla

- **Este chat coordina**: contratos, reparto, revisión e integración. No implementa streams completos.
- **Subagentes**: uno por stream, rama propia y archivos propietario disjuntos; máximo 4 a la vez.

### 8.2 W0 — contratos (serie, coordinador)

Congelar antes de paralelizar: `schema.prisma` (campos de `AppBuild` + `ProductStockSubscription`), JSON de `/api/app/version`, SDL GraphQL de suscripciones, lista de claves i18n.

### 8.3 Oleadas

| Oleada | Stream | Archivos |
| --- | --- | --- |
| W1a | `release-api`: `/api/app/version`, `/api/app/download`, publish + 6 highlights, refresco de artefacto | `app/api/app/**`, `lib/app-release/**`, `app/api/admin/security/app-builds/**` |
| W1b | `expo-release-script`: script de publicación + sync desde EAS | `scripts/publish-expo-release.mjs`, `docs/ops/releases.md` |
| W1c | `announce`: push a todos al publicar | `lib/notifications/app-release-announcement.ts`, `lib/cron.ts` |
| W1d | `stock-backend`: suscripciones + hooks + retirar broadcast | `lib/stock/**`, `lib/notifications/stock-*`, `product.ts` (bloques nuevos) |
| W2a | `app-download`: `apkDownload.ts` + UI pausa/progreso/instalador | `src/lib/updates/apkDownload.ts`, `UpdatesPanel.tsx` |
| W2b | `app-subscriptions`: botón “Avísame”, inbox, API | `ProductModal.tsx`, `src/api/shop.ts`, `NotificationsInboxModal.tsx` |
| W2c | `app-navbar`: hide-on-scroll | `BottomPill.tsx`, `TabBarVisibility.tsx`, 3 pantallas |
| W3 | integración: merge, `tsc`, jest, prueba en dispositivo, migraciones | coordinador |

### 8.4 Reglas de integración

- Ramas: `feat/release-api`, `feat/expo-release-script`, `feat/release-announce`, `feat/stock-subscriptions`, `feat/app-download`, `feat/app-subscriptions`, `feat/navbar-hide`.
- Solo el coordinador toca `package.json`, `pnpm-lock.yaml`, `app.json`, `typeDefs.ts`, `i18n/*`, `App.tsx`.
- Cada subagente entrega diff resumido + tests ejecutados + decisiones tomadas.
- “Hecho” = tests verdes, sin secretos, `tsc` sin errores nuevos (los 18 preexistentes no cuentan).

---

## 9. Aparcado: build propio + endpoint con 500 KB/s (no implementar ahora)

Se conserva el diseño para cuando se mueva el repo a `versiones.isp.cupet.cu`:

1. Docker de build (JDK + Android SDK + Node/pnpm) con el **mismo keystore** de EAS (verificar `certSha256`; si cambia, nadie puede actualizar).
2. `scripts/build-android.sh` → `expo prebuild` + `gradlew assembleRelease` + `sha256`.
3. APK a `/srv/kmcero-releases`, montado `:ro` en nginx (`app-service`):
   `limit_rate_after 1m; limit_rate 500k; limit_conn perip 2;` → los bytes **no** pasan por Next.
4. Retención de las 3 últimas versiones.

**Disparador para retomarlo**: cuando el volumen de descargas o el costo de EAS lo justifiquen. Requisitos del host: 4 vCPU / 8 GB RAM / 15 GB libres (primera compilación 10–20 min).

---

## 10. Riesgos

1. **Caducidad de la URL del artefacto de EAS** → diseño con `/api/app/download` que redirige a URL fresca + reintento de la app al recibir 403/404. Verificar el mecanismo real de refresh en W1a.
2. **`REQUEST_INSTALL_PACKAGES` exige APK nueva** → primera vez instalación manual; después el flujo in-app queda completo.
3. **Suscripción de stock solo desde la APK** → el guard de cliente oficial (`unofficialClientRejectionReason`) debe estar activo también en GraphQL, no solo en REST.
4. **Ruido de notificaciones de stock** → transición 0 → >0 + debounce 60 s obligatorios.
5. **Migraciones pendientes**: `20261213120000_fcm_settings` sigue sin aplicar en el servidor; la nueva debe desplegarse con `prisma migrate deploy` antes de usar el panel.
6. **El APK pesa**: la app debe avisar tamaño y no descargar en datos móviles sin confirmación (mejora sugerida).

---

## 11. Estimación

| Fase | Est. |
| --- | --- |
| 1 Registro/sync de versión desde Expo | 1–1,5 d |
| 2 Endpoints `/api/app/version` y `/api/app/download` | 1 d |
| 3 Publicación 6 features + aviso push | 1–1,5 d |
| 4 Descarga in-app (pausa/reanudación/reintentos/instalador) + OTA en login | 2–3 d |
| QA en dispositivo | 1 d |

**Total: 6–8 días**, paralelizable en 3–4 subagentes.
