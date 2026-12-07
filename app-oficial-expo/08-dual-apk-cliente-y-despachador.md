# 8. Dual APK: comprador + despachador (mismo backend)

Brief accionable para que el desarrollador de la **APK cliente** prepare HMAC + SHA-256 y para que backend/ops habiliten **dos APKs oficiales** contra el mismo servidor. **No es una guía de implementación de código de servidor** (el allowlist multi-paquete ya existe).

**Última revisión contra código:** marzo 2026  
**Referencias:** `lib/attestation/app-hmac.ts`, `lib/attestation/hmac-keyring.ts`, `lib/attestation/app-installation.ts`, `prisma/schema.prisma` (`AppBuild`), informe previo `docs/informes/2026-09/29/dos-apks-oficiales-packageid.md`, vars en `07-envs-attest-captcha-login.md`.

---

## 1. Contexto

KM CERO opera **dos aplicaciones Android distintas** contra el **mismo backend**:

| APK | `packageId` | Rol |
| --- | --- | --- |
| **Comprador (cliente)** | `cu.cupet.isp.kmcerocliente` | BUYER: catálogo, carrito, pago |
| **Despachador** | `cu.cupet.isp.kmcerodespachador` | Staff: pickup / cobro / sync offline |

Cada APK tiene su propio certificado de firma (`certSha256`). En attest, el servidor valida que el `packageId` y el `certSha256` **declarados** estén en allowlist (vía HMAC legacy) y, si usas `app-key`, que exista una fila **`AppBuild` ACTIVE** con la tupla exacta `(packageId, certSha256, versionCode, channel)`.

El secreto HMAC y el token de `User-Agent` suelen ser **compartidos** entre ambas APKs; lo que las distingue es el **package + cert** (y el build registrado).

---

## 2. Qué hace el backend hoy (sin implementar nada nuevo)

### 2.1 Allowlist CSV (`app-hmac` legacy) — **ya multi-APK**

En `lib/attestation/app-hmac.ts`:

- `OFFICIAL_APP_PACKAGE_ID` → lista CSV de packages permitidos.
- `OFFICIAL_APP_CERT_SHA256` → lista CSV de fingerprints (hex; se normalizan quitando `:` y pasando a minúsculas).
- `OFFICIAL_APP_HMAC_KEY` → **un solo** secreto compartido.
- MAC esperado: `HMAC_SHA256(key, \`${nonce}.${packageId}.${certSha256}\`)`.

Si la allowlist de packages (o de certs) está **vacía**, ese filtro no se aplica. Si tiene valores, el valor enviado debe estar en la lista.

**Importante:** en `app-hmac` las listas son **independientes** (cualquier package permitido + cualquier cert permitido + MAC válido). El emparejamiento estricto package↔cert↔versión lo hace **`AppBuild`** en la vía `app-key`.

### 2.2 Keyring HMAC (`app-key` / bootstrap)

`lib/attestation/hmac-keyring.ts` arma el keyring con:

| Variable | Rol |
| --- | --- |
| `OFFICIAL_APP_HMAC_CURRENT_KID` + `CURRENT_KEY` | kid actual |
| `OFFICIAL_APP_HMAC_PREVIOUS_KID` + `PREVIOUS_KEY` | rotación |
| `OFFICIAL_APP_HMAC_KEY` | entra como `kid=legacy` |

No hay un HMAC distinto por package en env: **ambas APKs reutilizan el mismo keyring** (recomendado). Rotar kids al lanzar builds nuevos, no por “ser cliente vs despachador”.

### 2.3 `OFFICIAL_APP_UA` — **valor único (no CSV)**

`classifyClient()` / señales de app miran si el `User-Agent` **contiene** el substring `OFFICIAL_APP_UA` (un solo token). Ambas APKs deben embeber el **mismo** token (p. ej. el de `EXPO_PUBLIC_OFFICIAL_UA_TOKEN`) **y** un UA tipo Chrome para no caer en poison operativo. Ver `02-autenticacion-sesion-e-identidad-app.md`.

### 2.4 `AppBuild` (Prisma) — **ya multi-APK por filas**

Único compuesto: `(packageId, certSha256, versionCode, channel)`.

Con `APP_INSTALLATION_MODE=shadow|enforce`, el enrollment `app-key` exige fila **ACTIVE** exacta. Alta: panel Seguridad → App builds o `POST /api/admin/security/app-builds`.

### 2.5 ¿Hace falta cambio de código?

| Capacidad | ¿Código actual? | Acción típica |
| --- | --- | --- |
| Varios `packageId` en HMAC | **Sí** (CSV) | Ampliar/verificar envs en el entorno que atiende (local / staging / prod) |
| Varios `certSha256` | **Sí** (CSV) | Añadir fingerprint del cliente sin quitar el del despachador |
| Varios builds oficiales | **Sí** (`AppBuild` por tupla) | Crear filas para `kmcerocliente` |
| UA distinto por APK | **No** (un substring) | Compartir el mismo token UA |
| Emparejar package↔cert en `app-hmac` | **No** (listas sueltas) | Opcional a futuro; hoy confiar en AppBuild / ops cuidadosa |
| HMAC distinto por APK | **No** en env | Reutilizar keyring; no hace falta código para dual-APK básico |

**Veredicto:** para que funcionen las dos APKs **no hace falta merge de código de allowlist**. Hace falta **ops/config**: envs CSV correctos en el servidor real + filas `AppBuild` del cliente + alinear pruebas. Si prod aún rechaza `kmcerocliente` con `400` en HMAC, casi seguro es **config desplegada**, no ausencia de soporte CSV (histórico sep 2026 en el informe dual-APK).

---

## 3. Foto del `.env` local (sin secretos)

Inspección de forma (valores secretos **no** se reproducen aquí):

| Variable | Estado observado | Lectura operativa |
| --- | --- | --- |
| `OFFICIAL_APP_PACKAGE_ID` | Presente, **CSV de 2**: `kmcerocliente` + `kmcerodespachador` | Allowlist local ya dual |
| `OFFICIAL_APP_CERT_SHA256` | Presente, **2** fingerprints (64 hex, estilo con `:`) | Debe incluir el cert real del APK cliente que vas a firmar |
| `OFFICIAL_APP_HMAC_KEY` | Presente (un valor) | Compartido; reutilizable por el cliente |
| `OFFICIAL_APP_HMAC_CURRENT_*` / `PREVIOUS_*` | **Ausentes** | Bootstrap `app-key` cae a `kid=legacy` si solo hay `OFFICIAL_APP_HMAC_KEY` |
| `OFFICIAL_APP_UA` | Presente (token único ~22 chars) | Compartido; no es CSV |
| `APP_INSTALLATION_MODE` | `shadow` | `app-key` + PoP en sombra; legacy HMAC sigue con `accept` |
| `APP_LEGACY_HMAC_MODE` | `accept` | `app-hmac` permitido |
| `FINGERPRINT_MODE` | `enforce` | Sin `x-dp` válido fallan flujos sensibles |
| `APP_TEST_PACKAGE_ID` | **`cu.cupet.isp.kmcerodespachador`** | Las pruebas locales “oficiales” están ancladas al **despachador** |
| `APP_ATTEST_MODE` | `legacy-hmac` | Scripts de test usan vía HMAC, no AppBuild |

Por eso “parece solo despachador”: la allowlist puede ya listar ambos packages, pero **scripts/pruebas** y a menudo **prod** históricamente priorizan `kmcerodespachador`. El APK cliente necesita su **cert propio** verificado en CSV + (si `app-key`) su **AppBuild**.

> Cambiar `.env` local **no** actualiza producción. Hay que desplegar/reiniciar el entorno que sirve `www.kmcero.cu` (o staging).

---

## 4. Checklist — desarrollador de la APK cliente

### 4.1 Lo que puedes hacer YA (sin esperar merge de servidor)

1. Fijar `applicationId` / `package`: `cu.cupet.isp.kmcerocliente`.
2. Obtener el **SHA-256 del certificado de firma** del build que vas a probar (debug o release; el que uses contra el backend).
3. Preparar el cliente HTTP: UA híbrido Chrome + token oficial; mismos headers anti-poison que la guía Expo.
4. Implementar attest `app-hmac` (o `app-key` si Keystore/PoP ya está):  
   `mac = HMAC_SHA256(secret, nonce + "." + packageId + "." + certSha256Normalizado)`.
5. Armar un paquete de entrega a backend/ops (sección 4.3) **sin pegar la key completa en chat** si puedes evitarlo.

### 4.2 Cómo sacar el SHA-256

**Desde APK firmado (JDK `keytool`):**

```powershell
keytool -printcert -jarfile .\kmcerocliente.apk
```

Busca la línea **SHA256**; el servidor acepta con o sin `:` (normaliza a 64 hex minúsculas).

**Desde keystore:**

```powershell
keytool -list -v -keystore .\tu-release.keystore -alias TU_ALIAS
```

**EAS / Expo:** en el build firmado por EAS, usa el fingerprint del keystore de ese perfil (`eas credentials` → Android → fingerprints) o `keytool`/`apksigner` sobre el `.apk`/`.aab` descargado. El valor debe ser el de la **firma que lleva el binario instalado**, no un cert de otro flavor.

**Android Studio:** Gradle → *signingReport*.

### 4.3 HMAC: ¿generar uno nuevo o reutilizar?

| Opción | Cuándo |
| --- | --- |
| **Reutilizar** `OFFICIAL_APP_HMAC_KEY` / keyring actual | Default recomendado: ambas APKs oficiales, mismo backend |
| **Kid nuevo** (`CURRENT_KID`/`KEY`) | Rotación por compromiso o por política de versión; no “porque es la app cliente” |
| **Secreto distinto solo para cliente** | El código **no** tiene env por package; implicaría cambio de diseño (fuera de este brief) |

Pide a ops el secreto por canal seguro (1Password, vault, handoff privado). En chat: confirma “recibí key de N caracteres / kid=…”; no reenvíes el material.

### 4.4 Datos a entregar al backend / ops

Entrega una nota corta con:

- `packageId`: `cu.cupet.isp.kmcerocliente`
- `certSha256`: fingerprint 64 hex (puedes pegar fingerprint en chat; es público del cert)
- `versionCode` / `versionName` del build a autorizar
- `channel` previsto (`direct`, `dev`, `staging`, …) alineado con `EXPO_PUBLIC_APP_CHANNEL`
- Confirmación de que el UA embebe el mismo token que `OFFICIAL_APP_UA`
- Vía de attest: `app-hmac` y/o `app-key`
- Si `app-key`: kid de bootstrap que usa el binario (`legacy` u otro)

### 4.5 Qué NO compartir en chat

- Claves HMAC completas, JWT secrets, tokens de bypass.
- Keystores / passwords de firma.
- Preferible: fingerprints SHA-256, package ids, versionCode, kids **nombres**, longitud del secreto (“64 hex”).

---

## 5. Checklist — quien adapta el servidor (ops / backend)

### 5.1 Envs (producción / staging)

1. `OFFICIAL_APP_PACKAGE_ID=cu.cupet.isp.kmcerocliente,cu.cupet.isp.kmcerodespachador`
2. `OFFICIAL_APP_CERT_SHA256=<cert_cliente>,<cert_despachador>` (orden libre; ambos presentes)
3. Mantener `OFFICIAL_APP_HMAC_KEY` (o keyring CURRENT/PREVIOUS) compartido
4. `OFFICIAL_APP_UA` sin cambiar a CSV; mismo token en ambas apps
5. Revisar `APP_LEGACY_HMAC_MODE` / `APP_INSTALLATION_MODE` según la vía del cliente
6. Reiniciar / redesplegar el proceso que lee esas envs
7. (Pruebas) Actualizar `APP_TEST_PACKAGE_ID` / `APP_TEST_CERT_SHA256` al **cliente** cuando quieras validar esa APK

### 5.2 Filas `AppBuild`

Por cada build de comprador a autorizar:

| Campo | Ejemplo |
| --- | --- |
| `packageId` | `cu.cupet.isp.kmcerocliente` |
| `certSha256` | 64 hex del cert del APK cliente |
| `versionCode` | el del binario |
| `channel` | `direct` (o el acordado) |
| `status` | `ACTIVE` |
| `bootstrapKid` | opcional; alinear con kid del keyring |

Repetir lógica equivalente para despachador si aún no hay fila. Alta: admin Seguridad o `POST /api/admin/security/app-builds`.

### 5.3 Posibles cambios de código (solo si se pide después; alto nivel)

- **No necesarios** para dual allowlist CSV + AppBuild.
- Opcional: validar **pareja** package↔cert en `app-hmac` (hoy listas independientes).
- Opcional: keyring / política por `packageId` (hoy global).
- Opcional: `GET /api/app/version` por package (propuesta en guía 05; no bloquea attest).

---

## 6. Orden recomendado

1. **Sacar SHA-256** del APK/keystore del **cliente** (`keytool` / EAS credentials).
2. **HMAC:** reutilizar keyring/`OFFICIAL_APP_HMAC_KEY` existente; solo generar kid nuevo si hay rotación.
3. **Registrar `AppBuild` ACTIVE** para `(kmcerocliente, cert, versionCode, channel)` si usas `app-key` / `APP_INSTALLATION_MODE≠off`.
4. **Ampliar/verificar envs** en el servidor real (CSV packages + certs); redesplegar.
5. **Probar attest** con package del cliente (script `probe-attest-prod` / test de carrito con `APP_TEST_*` del cliente) y luego login/captcha.

---

## 7. Quién hace qué (resumen rápido)

| Actor | Ya / sin merge | Espera servidor/ops |
| --- | --- | --- |
| Dev APK cliente | Package id, SHA-256, integrar HMAC/UA/headers, build de prueba | Secreto HMAC por canal seguro; allowlist + AppBuild en el entorno objetivo; redeploy |
| Backend / ops | — | CSV dual en el entorno vivo, fila(s) AppBuild cliente, alinear `APP_TEST_*` si aplica |
| Código allowlist | **Ya soporta CSV multi-APK** | Solo cambios opcionales de endurecimiento (pareja package↔cert, etc.) |

---

## 8. Enlaces útiles en este repo

- [`07-envs-attest-captcha-login.md`](./07-envs-attest-captcha-login.md) — inventario de variables
- [`02-autenticacion-sesion-e-identidad-app.md`](./02-autenticacion-sesion-e-identidad-app.md) — UA + anti-poison
- [`06-seguridad-testing-cicd-y-operacion.md`](./06-seguridad-testing-cicd-y-operacion.md) — rotación, AppBuild, troubleshooting
- `docs/informes/2026-09/29/dos-apks-oficiales-packageid.md` — precedente dual-APK
- `scripts/probe-attest-prod.ts`, `scripts/test-app-hmac-flow.ts`, `scripts/official-app-add-to-cart.test.ts`
