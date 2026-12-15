# Brief para API/backend: adaptar attest a la APK (`mode=renew` / reemisión de device-pass)

**Fecha:** 2026-12-11  
**Alcance:** API de attest / device-pass en el backend (`tienda-virutal`). La APK **no cambia**.  
**Audiencia:** quien implementa o revisa el cambio en backend, y coordinación. Quien mantiene la APK puede leerlo para contrastar el contrato; **no** se le pide código ni rebuild.  
**Decisión fija:** la APK ya envía el contrato register → fallback `mode=renew`. Se adapta la **API** a ese contrato. El cliente se congela.

**Seguridad:** este documento solo nombra variables, códigos internos de log y fingerprints públicos de firma. No incluye secretos, tokens, HMAC ni valores de `.env`.

---

## 1. Resumen ejecutivo

Tras registrar un `AppBuild` ACTIVE, el **primer enroll** app-key (`t=4`) y el captcha funcionan. El fallo aparece cuando el device-pass (`x-dp`) caduca (~`DEVICE_PASS_TTL_SEC`, tip. 600 s) o se fuerza re-attest:

1. La APK reutiliza el mismo alias Keystore → mismo `jkt`.
2. Intenta de nuevo `mode=register` → la API responde 400 opaco (`installation_key_reused`).
3. La APK hace fallback: challenge fresco + `mode=renew` → la API responde 400 opaco (`attest_app_key_mode`).
4. El Alert del captcha muestra `http=renew` / `mode=t4` / `BAD_REQUEST_EMPTY`.

**Decisión de producto:** no revertir la APK; implementar en la API reemisión de `x-dp` (register idempotente y/o aceptación de `mode=renew` sin `x-dp` vigente).

---

## 2. Contexto del incidente (cronología)

### 2.1 Fallo inicial de captcha (AppBuild)

1. En APK `production-apk`, el login abría el modal de captcha y fallaba al “registrar dispositivo” / cargar el SVG.
2. Expo Go / `npx expo start` no reproducían el mismo bloqueo (usan otro camino de attest; ver §3).
3. Hipótesis (confirmada en código API + app): con `APP_INSTALLATION_MODE` en `shadow` o `enforce`, el enroll **app-key** exige una fila `AppBuild` ACTIVE cuya tupla coincida exactamente con el binario instalado.
4. Si falta o hay mismatch → reason interno `installation_build_not_active` → HTTP 400 con cuerpo vacío → sin `x-dp` → captcha no carga.
5. Se registró `AppBuild` ACTIVE en admin (`/dashboard/admin/security` → App builds). Tras eso, el **primer enroll** OK y el captcha cargó.

Tupla de referencia ya usada (valores públicos / de build; no son secretos):

| Campo | Valor |
|-------|--------|
| `packageId` | `cu.cupet.isp.kmcerocliente` |
| `channel` | `direct` (= `EXPO_PUBLIC_APP_CHANNEL` del perfil production / production-apk) |
| `versionCode` | el del APK instalado (ej. `6` si el Alert muestra `vc=6`) |
| `certSha256` | SHA-256 del cert de firma del APK, 64 hex minúsculas (ej. `6f3ef1d9c44fc84be452fb7b1d149a252adaac33399dcce19c063c12cc578f20`) |
| `status` | `ACTIVE` |

**No confundir canales:** el canal EAS Update del perfil (`production-apk` en `eas.json`) **no** es el `AppBuild.channel`. La app envía `APP_CHANNEL` / `EXPO_PUBLIC_APP_CHANNEL` (heredado: `direct`). La fila admin debe usar `direct`.

### 2.2 Segundo fallo: renovación tras TTL

1. Tras ~TTL del device-pass (`DEVICE_PASS_TTL_SEC`, tip. 600 s) o al forzar re-attest (margen cliente ~120 s antes de `exp`), hace falta un `x-dp` nuevo.
2. Keystore reusa el mismo alias → mismo `jkt` ya persistido en BD como `AppInstallationKey.thumbprint`.
3. Primer síntoma: Alert 400 opaco en fase attest (cuerpo vacío; poco diagnóstico al usuario).
4. La APK se actualizó con fallback register → renew. Tras desplegar esa APK, el Alert pasó a mostrar campos útiles:

```
BAD_REQUEST_EMPTY/400 phase=attest step=attest mode=t4 http=renew
channel=direct vc=6 cert=6f3ef1d9 keys transport=1 salt=1 hmac=1
```

5. Eso **confirma** que el cliente ya intenta `mode=renew` y que la API lo rechaza. Keys de transporte/HMAC/salt están OK (`…=1`); no es un problema de meta ni de rebuild por keys.
6. Decisión: **congelar la APK** (register→renew se queda). Implementar soporte en API.

### 2.3 Qué ya funciona (no reabrir)

| Tema | Estado |
|------|--------|
| AppBuild ACTIVE alineado | OK — primer enroll y captcha OK |
| Camino app-key (`t=4`) | OK en el primer enroll |
| Keys transporte / salt / HMAC en binario | OK (`keys …=1` en Alert) |
| Fallback renew en APK | Implementado y visible (`http=renew`) |

El trabajo pendiente es **solo** reemisión de device-pass en backend.

---

## 3. Distinciones técnicas (web vs APK)

Confundir estos caminos lleva a soluciones incorrectas (forzar web-attest, rebuild innecesario, tocar AppBuild cuando ya está bien).

### 3.1 Tipos de attest / device-pass

| | APK oficial (producción) | Web / Expo Go (referencia) |
|--|--------------------------|----------------------------|
| Tipo de request | `a.type = app-key` | Web: signals + webProof; Expo Go: `app-hmac` |
| Clasificación en `x-dp` | `t=4` (PoP / instalación) | Web tip. `t=3`; Expo Go también hmac `t=3` |
| Identidad en BD | `AppInstallation` + `AppInstallationKey` con `jkt` único | Sin `jkt` comparable; renovación reentrante distinta |
| Exige `AppBuild` ACTIVE | Sí (`registerAppInstallation`) | No (hmac / web) |
| Renovación actual | register → (si 400) renew; **sin** `x-dp` vigente | Web: `ensureDevicePass` re-atesta y emite nuevo dp; **no** es el mismo handler app-key |

**No** clonar el attest web desde la APK oficial: eso degradaría a un canal distinto (hmac / suspect) y no es el modelo de identidad instalacional.

### 3.2 Channel de install vs canal EAS Update

| Concepto | Origen | Valor tip. production-apk |
|----------|--------|---------------------------|
| `AppBuild.channel` / payload enroll | `EXPO_PUBLIC_APP_CHANNEL` (perfil `production` → hereda `direct`) | `direct` |
| Canal EAS Update (OTA) | `eas.json` → `channel: "production-apk"` | `production-apk` |

Unique de Prisma: `(packageId, certSha256, versionCode, channel)`. Un typo de channel (`production-apk` en admin) crea otra fila o deja el enroll sin match ACTIVE.

### 3.3 Rotate de instalación ≠ renew de device-pass

`POST /api/client/installations/rotate` exige `x-dp` vigente + PoP + **clave nueva**. Sirve para rotar material criptográfico cuando el dp aún vive. **No** cubre el caso “dp muerto + mismo `jkt`”, que es exactamente el de la APK tras TTL. La APK **no** usa rotate en ese escenario (comentado en `src/api/attest.ts`).

---

## 4. Flujo esperado vs flujo actual

### 4.1 Primer enroll (ya OK)

```
GET  challenge (purpose: installation-enrollment)
  → nonce (+ hmacKids opcionales)
POST app-key  mode=register
  → payload: packageId, certSha256, versionCode, channel, publicKeySpki, jkt,
             registrationSignature, bootstrap { kid, mac }
  → API: valida AppBuild ACTIVE, firmas enroll + bootstrap, consume nonce,
         crea AppInstallation + AppInstallationKey, emite x-dp (t=4)
  → cliente guarda dp + installationMeta (installationId, keyId, buildId, jkt)
```

### 4.2 Renovación (lo que debe ocurrir)

```
TTL / margen → cliente necesita x-dp nuevo
GET  challenge fresco
POST app-key  mode=register  (mismo jkt; payload enroll/bootstrap equivalente)
  → Ideal API (acción A): jkt ACTIVE + firmas OK → reemitir dp (idempotente)
  → Hoy API: installation_key_reused → 400 opaco

Si register 400/404 opaco y hay jkt conocido en meta:
GET  challenge fresco otra vez
POST app-key  mode=renew   (mismo payload de enroll/bootstrap; NO envía x-dp)
  → Ideal API (acción B): aceptar renew, verificar firmas, reemitir dp
  → Hoy API: payload.mode !== 'register' → attest_app_key_mode → 400 opaco
```

### 4.3 Qué hace hoy la API en `register` con `jkt` existente

Archivo: `tienda-virutal/lib/attestation/app-installation.ts` → `registerAppInstallation`.

Tras validar campos, AppBuild ACTIVE, firma de enrollment y bootstrap HMAC, y consumir el nonce, en transacción Prisma:

1. `findUnique` de `AppInstallationKey` por `thumbprint = jkt`.
2. Si existe → `throw new Error('installation_key_reused')`.
3. El catch mapea a `{ ok: false, reason: 'installation_key_reused' }`.
4. El handler (`lib/fingerprint/attest-handlers.ts`) traduce cualquier deny a `opaqueEmptyResponse('attest_app_key_denied', …, 400)` (cuerpo vacío al cliente).

No hay rama de “misma clave ACTIVE → reemitir `dp`”.

### 4.4 Qué hace hoy la API con `mode=renew`

Archivo: `tienda-virutal/lib/fingerprint/attest-handlers.ts` (rama `appRequest.type === 'app-key'`):

```ts
if (payload.mode !== 'register') {
  return opaqueEmptyResponse('attest_app_key_mode', 'client-attest', 400)
}
```

Cualquier modo distinto de `register` (incluido `renew`) se corta **antes** de llamar a `registerAppInstallation`. Reason interno de log: `attest_app_key_mode`.

### 4.5 Qué hace la APK en el fallback renew (contrato real; no pedir cambios)

Archivo: `kmcero-app/src/api/attest.ts` → camino `useAppKey`.

1. `ensureSigningKey()` → mismo `jkt` si el alias Keystore no cambió.
2. Si hay `installationMeta.jkt` igual al actual → `canRenew = true`.
3. Intenta `signAndPost('register', …)` con challenge del GET inicial.
4. Si el error es 400/404 opaco (`BAD_REQUEST_EMPTY` / `NOT_FOUND_EMPTY` / status 400|404) **y** `canRenew`:
   - GET challenge fresco (nuevo nonce).
   - `signAndPost('renew', …)` con el **mismo** shape de payload (mode, nonce, packageId, certSha256, versionCode, channel, publicKeySpki, jkt, registrationSignature, bootstrap).
5. **No** adjunta header `x-dp` en ese POST: el dp ya caducó; por eso se renueva por attest, no por rotate.
6. Espera respuesta con `dp` (+ idealmente `installationId`, `keyId`, `buildId`, `jkt`) y la persiste.

El Alert usa `httpStep` (`register` | `renew`) → por eso aparece `http=renew` cuando falla el segundo POST.

---

## 5. Evidencia y síntomas

### 5.1 Alert en cliente (público / seguro)

Campos útiles del caso actual:

| Campo | Lectura |
|-------|---------|
| `BAD_REQUEST_EMPTY` / status 400 | Respuesta opaca; el body no trae reason al cliente |
| `phase=attest` / `step=attest` | Fallo en enroll / re-attest, no en meta ni en SVG captcha puro |
| `mode=t4` | Camino app-key (oficial) |
| `http=renew` | El POST que falló fue el de `mode=renew` (fallback ya activo) |
| `channel=direct` / `vc=` / `cert=` | Datos a cruzar con AppBuild (ya OK en el primer enroll) |
| `keys transport=1 salt=1 hmac=1` | **No** es fallo de keys EAS / transporte |

### 5.2 Códigos internos esperados en logs de servidor

| Reason / tag (log) | Cuándo |
|--------------------|--------|
| `attest_app_key_mode` | POST app-key con `mode ≠ register` (hoy: todo `renew`) |
| `installation_key_reused` | `register` con `jkt` ya en `AppInstallationKey` |
| `attest_app_key_denied` | Wrapper opaco del handler cuando `registerAppInstallation` retorna `ok: false` (incluye reused, build not active, firmas, etc.) |
| `installation_build_not_active` | AppBuild ausente o no ACTIVE (incidente **previo**; ya resuelto si el primer enroll OK) |

El cliente **no** ve estos strings; solo el 400 vacío. Ops debe mirar logs `[client-attest] app-key denied …` / `attest_app_key_mode`.

### 5.3 Secuencia que produce el Alert actual

1. `x-dp` expiró o está en margen de renovación.
2. POST `mode=register` → 400 (`installation_key_reused` → `attest_app_key_denied`).
3. APK: challenge + POST `mode=renew` → 400 (`attest_app_key_mode`).
4. Captcha / flujo que depende de `ensureFreshDevicePass` falla → Alert con `http=renew`.

---

## 6. Contrato que la API debe cumplir

La APK **ya** implementa este contrato. La API debe hacer que termine en emisión de `x-dp`, no en 400.

### 6.1 Request común (register y renew)

- Método: POST al path de attest (alias opaco de meta; vía app).
- Cuerpo (claves pueden ir renombradas por `meta.keys`; forma canónica):

```json
{
  "a": {
    "type": "app-key",
    "payload": {
      "mode": "register" | "renew",
      "nonce": "<challenge>",
      "packageId": "cu.cupet.isp.kmcerocliente",
      "certSha256": "<64 hex>",
      "versionCode": <int>,
      "versionName": "<opcional>",
      "channel": "direct",
      "publicKeySpki": "<base64url SPKI>",
      "jkt": "<thumbprint base64url 43>",
      "registrationSignature": "<base64url ECDSA sobre canonical enroll>",
      "bootstrap": { "kid": "<kid>", "mac": "<mac>" }
    }
  }
}
```

- Canonical de enroll (referencia API): `KM-CERO-ENROLL/1` + líneas `nonce`, `packageId`, `certSha256`, `versionCode`, `channel`, `jkt`.
- Bootstrap: HMAC sobre canonical bootstrap (`KM-CERO-BOOTSTRAP/1` + kid + hash enroll + registrationSignature), kid del keyring oficial.
- **Renew no envía `x-dp`**. No exigir device-pass vigente para aceptar `mode=renew`.

### 6.2 Respuesta de éxito (ambos modos)

Misma forma que el register exitoso actual (`jsonAttest` en el handler):

- `dp` — JWT device-pass (`t=4` / app installation).
- `installationId`, `keyId`, `buildId`, `jkt`, `assurance` — para que el cliente actualice `installationMeta`.

HTTP 200 (o el status de éxito que ya usa attest). Cuerpo no vacío.

### 6.3 Semántica pedida

| Modo | Comportamiento esperado |
|------|-------------------------|
| `register` + `jkt` nuevo | Como hoy: crear installation + key + emitir `dp`. |
| `register` + `jkt` ya ACTIVE, firmas OK, AppBuild ACTIVE | **Idempotente:** no 400; reemitir `dp` ligado a la instalación/clave existente (acción A). |
| `renew` + mismo `jkt` ACTIVE, firmas OK, AppBuild ACTIVE, **sin** `x-dp` | Aceptar; verificar firmas/PoP enroll+bootstrap; reemitir `dp` (acción B). |
| `renew` / `register` con firmas inválidas, build no ACTIVE, jkt desconocido (renew), clave revocada, etc. | Seguir denegando (400 opaco); no abrir agujeros. |

Idempotencia de nonce: el cliente ya pide challenge fresco antes de renew. La API debe consumir nonce como en enroll; no reutilizar firmas de un nonce ya gastado.

---

## 7. Acciones backend concretas

Preferido: **A + B**. Con una sola también se desbloquea el flujo de la APK actual, pero ambas cubren el contrato completo.

### 7.1 Acción A — register idempotente

**Dónde:** `lib/attestation/app-installation.ts` (`registerAppInstallation`), eventualmente el handler si hace falta ramificar respuestas.

**Idea:**

1. Tras validar AppBuild + firmas + bootstrap + consumir nonce (mismo orden de seguridad que hoy).
2. Si `findUnique` por `thumbprint = jkt` encuentra clave:
   - Si estado usable (ACTIVE / no revocada — según modelo actual): **no** crear otra installation; emitir `issueAppDevicePass` con `installationId`, `keyId`, `buildId`, `revocationVersion`, `thumbprint` existentes; actualizar `lastUserAgent` / `lastIp` si aplica.
   - Si revocada / no usable: deny con reason claro en log (no reabrir enroll fresco con el mismo jkt).
3. Si no existe: crear como hoy.

**Efecto en la APK:** el primer POST (`register`) ya obtiene `dp`; el fallback renew **deja de dispararse** en el caso feliz. El Alert con `http=renew` deja de aparecer en renovación normal.

### 7.2 Acción B — aceptar `mode=renew`

**Dónde:** `lib/fingerprint/attest-handlers.ts` (quitar el corte `payload.mode !== 'register'`) + lógica en `app-installation.ts` (función dedicada o rama en el mismo flujo).

**Idea:**

1. Aceptar `mode === 'renew'` (y seguir aceptando `register`).
2. No exigir header `x-dp` ni PoP de device-pass para este POST.
3. Reutilizar las mismas validaciones de enroll: campos, thumbprint, AppBuild ACTIVE, firma registration, bootstrap HMAC, consume nonce.
4. Resolver instalación por `jkt`; si no hay clave conocida → deny.
5. Reemitir `dp` con los mismos campos que A.

**Efecto en la APK:** aunque register siga devolviendo 400 por reused, el segundo POST (`renew`) cierra el flujo que el cliente **ya** hace.

### 7.3 Qué no alcanza

| Pieza | Por qué no sustituye A/B |
|-------|---------------------------|
| `POST …/installations/rotate` | Exige `x-dp` vigente + clave **nueva**; la APK no lo llama con dp muerto. |
| Forzar `app-hmac` en prod | Otro tipo (`t=3`); bypass del modelo app-key / AppBuild. |
| Solo subir TTL | Mitigación ops temporal; no corrige reemisión. |

### 7.4 Orden de implementación sugerido

1. Tests de contrato: register idempotente con mismo jkt; renew sin `x-dp`; deny con firma mala / build inactive / jkt desconocido en renew.
2. Implementar A y B (ideal).
3. Desplegar API.
4. Verificar con la **misma** APK ya en campo (sin rebuild): esperar > TTL o forzar refresh → captcha / attest OK.
5. Confirmar en logs que ya no aparecen `installation_key_reused` / `attest_app_key_mode` en el camino feliz de renovación.

---

## 8. Fuera de alcance / qué NO hacer

- Pedir cambios a la APK (revertir renew, desactivar fallback, “adaptar cliente a la API”).
- Forzar attest web o `app-hmac` (`t=3`) desde la APK oficial de producción.
- Rebuild de APK “por keys” de transporte/HMAC: el Alert ya muestra `keys …=1`.
- Tocar o recrear `AppBuild` si ya está ACTIVE y alineado (el primer enroll lo demostró).
- Apagar `APP_INSTALLATION_MODE` o bajar a `off` solo para “hacer pasar” el captcha.
- Tratar rotate con dp vigente como solución al caso dp muerto + mismo jkt.
- Pegar secretos, HMAC, pins privados o valores de `.env` en issues / commits / chat.

---

## 9. Mitigación ops temporal (mientras se despliega la API)

Puente operativo; **no** sustituye A/B.

| Acción | Efecto | Riesgo / cuidado |
|--------|--------|------------------|
| Subir `DEVICE_PASS_TTL_SEC` | Menos caducidades en la ventana de despliegue | Ventana de reuso de dp más larga; revertir tras el fix |
| Retirar / limpiar la `AppInstallationKey` del device en admin (o vía ops controlada) | Permite un `register` “fresco” con el mismo Keystore solo si el servidor deja de ver el jkt — en la práctica puede requerir borrar la fila de clave/instalación; el Keystore del teléfono **sigue** emitiendo el mismo jkt | Vuelve a fallar al próximo TTL si la API aún no reemite; no hacerlo a ciegas en masa |
| No distribuir otra APK “sin renew” | Evita rollback del contrato | — |

Si se limpia una key en BD: documentar device/usuario, confirmar AppBuild intacto, y avisar que es temporal hasta el deploy de A/B.

---

## 10. Criterio de éxito

Con la **APK actual sin cambios** (la que ya muestra `http=renew` al fallar):

1. Primer enroll + captcha (AppBuild ACTIVE) se mantiene igual que ahora.
2. Tras esperar más del TTL (o forzar renovación de device-pass), el flujo register → renew **deja de devolver 400** y emite un `x-dp` nuevo (`t=4`).
3. El Alert `BAD_REQUEST_EMPTY` / `http=renew` deja de aparecer en renovación normal.
4. En logs server, el camino feliz de renovación no registra `attest_app_key_mode` ni `installation_key_reused` como deny terminal.
5. Captcha SVG vuelve a cargar cuando el flujo depende de un `x-dp` recién renovado.

---

## 11. Referencias de código (solo rutas; evidencia)

| Pieza | Rol |
|-------|-----|
| `tienda-virutal/lib/fingerprint/attest-handlers.ts` | Corte `mode !== 'register'` → `attest_app_key_mode`; deny app-key → 400 vacío |
| `tienda-virutal/lib/attestation/app-installation.ts` | `registerAppInstallation`; `installation_key_reused`; AppBuild `findUnique` |
| `tienda-virutal/app/api/client/installations/rotate/route.ts` | Rotate con `x-dp` vigente; no cubre dp muerto |
| `tienda-virutal/lib/fingerprint/server.ts` | `DEVICE_PASS_TTL_SEC` / `issueAppDevicePass` |
| `kmcero-app/src/api/attest.ts` | Fallback register → renew; `httpStep` para Alert; no usa rotate con dp caducado |
