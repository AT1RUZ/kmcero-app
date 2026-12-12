# Captcha en APK — AppBuild (app-key) primero

[Índice](./README.md) · [Seguridad (v0.1.0)](../v0.1.0/05-seguridad.md) · Checklist EAS: [`docs/eas-production-env-checklist.md`](../../eas-production-env-checklist.md)

Guía operativa para el Alert de captcha en **APK production-apk**. Hipótesis principal (verificada en código API + app): el fallo de registro de dispositivo **no** es keys/transporte/HMAC si meta ya abre; es **`AppBuild` ACTIVE ausente o no coincidente** para el camino **app-key (`t=4`)**.

**Seguridad:** nunca pegues valores de `.env`, HMAC, pins privados ni tokens en issues/commits/chat. Aquí solo van **nombres** de variables. El fingerprint `certSha256` (64 hex) es público del cert de firma; se puede compartir con ops.

---

## 0. Causa primaria (AppBuild / app-key)

Cadena en APK firmada con `APP_INSTALLATION_MODE≠off` en servidor:

1. Meta OK → aliases/paths listos.
2. Attest **app-key** (`POST` enroll) → el servidor hace `AppBuild.findUnique` por tupla exacta y exige `status === ACTIVE`.
3. Si no hay fila ACTIVE → **HTTP 400 cuerpo vacío** (`opaqueEmptyResponse` / reason interno `installation_build_not_active`).
4. Sin `x-dp` → el modal de captcha no carga el SVG → Alert de captcha.

Tupla obligatoria (Prisma `@@unique`):

`packageId` + `certSha256` + `versionCode` + `channel`

Para **production-apk** actual (según desarrollador / perfil):

| Campo | Valor esperado |
| --- | --- |
| `packageId` | `cu.cupet.isp.kmcerocliente` |
| `channel` | **`direct`** (ver §3; no confundir con canal EAS Update `production-apk`) |
| `versionCode` | El del APK instalado (ej. `6` si el Alert muestra `vc=6`) |
| `certSha256` | SHA-256 del **cert de firma del APK instalado** (64 hex minúsculas) |
| `status` | `ACTIVE` |

**No** conviene forzar la APK de prod a `app-hmac` para “saltarse” AppBuild. Expo Go / `npx expo start` usan hmac porque no hay Keystore nativo; la APK oficial debe quedar en **app-key**.

**No** hace falta otro rebuild por vars de transporte/HMAC si el Alert ya muestra keys OK (`keys transport=1 salt=1 hmac=1`) y `phase`/`step` apuntan a attest 400.

---

## 1. Expo Go / `expo start` vs APK production-apk

| | Expo Go / `npx expo start` | APK `production-apk` (EAS) |
| --- | --- | --- |
| Módulo nativo Keystore | No (o incompleto) | Sí (`kmcero-keystore`) |
| Camino attest | **`app-hmac` (`t=3`)** — fallback | **`app-key` (`t=4`)** — preferido |
| Qué pide el servidor | Allowlist HMAC / CSV (`OFFICIAL_APP_*`); **no** exige fila `AppBuild` | `registerAppInstallation` → **sí** exige `AppBuild` ACTIVE |
| Challenge GET attest | Con `APP_INSTALLATION_MODE=off` → `purpose: legacy-app-hmac` | Con mode `shadow`/`enforce` → `purpose: installation-enrollment` |
| Captcha tras attest | Puede funcionar sin AppBuild | **Falla** sin AppBuild alineado (400 vacío → sin `x-dp`) |
| Bypass a hmac en prod | N/A | **No recomendado** |

Código app (`src/api/attest.ts`): `useAppKey = nativeAvailable && purpose !== 'legacy-app-hmac'`. En APK nativa con enrollment, siempre intenta **app-key**.

Código API:

- `lib/attestation/app-installation.ts` — `findUnique` + `build.status !== 'ACTIVE'` → `installation_build_not_active`.
- `lib/fingerprint/attest-handlers.ts` — cualquier deny de app-key → `opaqueEmptyResponse(..., 400)` (cuerpo vacío al cliente).

---

## 2. Dónde mirar el Alert

1. Instala la APK (`production-apk` o `preview`), **no** Expo Go.
2. Login → flujo que abre el modal de captcha.
3. Si falla, el cuerpo viene de `formatCaptchaLoadFailedAlert` (`useCaptcha` / i18n).

### Lectura rápida

| Señal en Alert | Interpretación |
| --- | --- |
| `phase=attest` / `step=attest` + `status=400` + `mode=t4` | **Primario:** AppBuild / enroll app-key |
| `channel=direct` + `vc=N` + `enroll pkg=…` + `cert=…` | Datos a cruzar con la fila admin |
| `phase=meta` o `keys transport=0` / `salt=0` / `hmac=0` | Checklist **secundario** EAS (§5); no es el caso AppBuild |
| `phase=challenge` con dp ya emitido | Path captcha / red; raro si el síntoma es “no registra dispositivo” |

---

## 3. Channel: `direct` vs canal EAS Update

En `eas.json`, perfil **`production-apk`**:

- `extends: production` → hereda `EXPO_PUBLIC_APP_CHANNEL: "direct"`.
- `channel: "production-apk"` es el **canal de EAS Update** (OTA), **no** el campo `AppBuild.channel`.

La app envía `APP_CHANNEL` (= `EXPO_PUBLIC_APP_CHANNEL`, default `direct`) en el payload de enroll. Por tanto la fila admin debe usar **`channel=direct`**, no `production-apk`.

Preview usa `EXPO_PUBLIC_APP_CHANNEL=preview` → AppBuild con `channel=preview`.

---

## 4. Procedimiento: registrar AppBuild ACTIVE

### 4.1 Obtener los cuatro campos

1. **packageId** — `cu.cupet.isp.kmcerocliente` (`android.package` / `EXPO_PUBLIC_APP_PACKAGE_ID`).
2. **versionCode** — del Alert (`vc=`) o del binario nativo (`Application.nativeBuildVersion` / `APP_VERSION_CODE`). Con EAS `autoIncrement` es el del APK instalado, no un valor inventado en `.env`.
3. **channel** — del Alert (`channel=`) o del perfil: **`direct`** para production / production-apk.
4. **certSha256** — del APK **firmado e instalado** (misma firma que lee el módulo nativo):

```powershell
keytool -printcert -jarfile .\kmcerocliente.apk
```

Busca **SHA256**; quita `:` y pasa a minúsculas (64 hex). Alternativas: `eas credentials` (fingerprints Android del keystore del perfil), `keytool -list -v -keystore …`, Gradle *signingReport*.

### 4.2 Dónde crear la fila

| Vía | Cómo |
| --- | --- |
| **Admin UI (recomendado)** | KM CERO → `/dashboard/admin/security` → pestaña **App builds** → “Autorizar build oficial” |
| **API admin** | `POST /api/admin/security/app-builds` (sesión admin) con JSON: `packageId`, `certSha256`, `versionCode`, `channel`, opcional `versionName`, `bootstrapKid` |
| **Prisma** | Último recurso ops: insert en modelo `AppBuild` con la misma unique y `status=ACTIVE` |

Campos del formulario admin (default `channel=direct`):

- Package ID, Cert SHA-256 (64 hex), Version code, Version name (opcional), Canal, Bootstrap kid (opcional; si se fija, debe coincidir con el kid del binario).

Tras crear, confirma en la tabla que el build queda **ACTIVE**. Si existía en `DRAINING`/`REVOKED`, reactiva o crea la tupla correcta (un unique distinto = otra fila).

### 4.3 Qué entregar a ops (sin secretos)

- `packageId`, `certSha256` (64 hex), `versionCode`, `channel=direct`
- Opcional: `versionName`, nombre del `bootstrapKid` (ej. `legacy`) — **nunca** el HMAC

### 4.4 Después de registrar

1. **No** hace falta rebuild solo por AppBuild (es fila en BD).
2. Reabre la app / fuerza re-attest (login → captcha).
3. Attest debe devolver `x-dp` `t=4`; el SVG del captcha debe cargar.
4. Si sigue 400 con keys OK: revisa que **cert/versionCode/channel** sean exactamente los del Alert (typo en hex, channel `production-apk` por error, versionCode viejo).

---

## 5. Checklist secundario — EAS keys / transporte

Solo si el Alert dice **`phase=meta`** o `keys transport=0` / `salt=0` / `hmac=0` (o meta decrypt failed). Entonces sí hay que alinear EAS y **rebuild nativo**.

| Variable | Notas |
| --- | --- |
| `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY` | Obligatoria en EAS production; no está en `eas.json` |
| `EXPO_PUBLIC_OPAQUE_WRAP_SALT` | Misma que backend |
| `KMCERO_BOOTSTRAP_HMAC` / `KMCERO_BOOTSTRAP_KID` | Secrets nativos; plugin embebe en binario |
| `EXPO_PUBLIC_POP_ORIGIN` | = `APP_POP_ORIGIN` del server |
| `EXPO_PUBLIC_API_BASE_URL` | Ya en `eas.json` production |

Perfiles: `preview` → env preview; `production` / `production-apk` → env **production**. Detalle: [`docs/eas-production-env-checklist.md`](../../eas-production-env-checklist.md).

**No copiar a prod:** `EXPO_PUBLIC_DEV_*`, bypass tokens, secretos de servidor.

---

## 6. Rebuild nativo — cuándo sí / cuándo no

| Situación | ¿Rebuild? |
| --- | --- |
| Falta / mal `AppBuild` ACTIVE | **No** — registrar en admin |
| Keys transporte/HMAC mal o ausentes en el binario (`phase=meta`, keys=0) | **Sí** — `eas build` del perfil |
| TLS pins / plugins / versionCode nuevo | **Sí** |
| Solo copy JS | OTA (`eas update`) puede bastar |

Tras un **nuevo** binario (nuevo `versionCode` o nuevo cert de firma): registrar **otra** fila AppBuild **antes** de distribuir.

```bash
npx eas-cli build -p android --profile production-apk
```

---

## 7. Checklist post-fix AppBuild

- [ ] Alert (si fallaba) mostraba `mode=t4` / attest 400 — no meta.
- [ ] Fila ACTIVE: `cu.cupet.isp.kmcerocliente` + cert del APK + `versionCode` del Alert + `channel=direct`.
- [ ] Login → captcha SVG carga; dispositivo registra (app-key).
- [ ] **No** se forzó bypass a app-hmac en prod.
- [ ] Solo si keys=0 / phase=meta: vars EAS + rebuild (checklist §5).

---

## Enlaces

| Doc | Para qué |
| --- | --- |
| [05-seguridad.md](../v0.1.0/05-seguridad.md) | Meta / attest / PoP (solo lectura) |
| [`docs/eas-production-env-checklist.md`](../../eas-production-env-checklist.md) | Vars EAS pre-build |
| README raíz | Secrets, OTA vs nativo, AppBuild |
| Backend (ops): admin Security → App builds; `lib/attestation/app-installation.ts` | Fuente de verdad del 400 |
