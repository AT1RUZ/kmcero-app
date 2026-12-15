# Justificación — cambios en servidor (captcha APK / app-key)

**Fecha:** 2026-12-11  
**Repos:** `kmcero-app` (ops) + API `tienda-virutal`  
**Síntoma:** APK `production-apk` falla al registrar dispositivo / cargar captcha; Expo Go o `npx expo start` no reproducen el mismo bloqueo.  
**Guía operativa:** [`docs/seguridad/2026/12/11/guias/v0.2.0/00-eas-captcha-apk.md`](guias/v0.2.0/00-eas-captcha-apk.md)

**Seguridad:** este documento solo nombra variables y acciones. No incluye secretos, tokens ni valores de `.env`.

---

## Resumen ejecutivo

| ¿Hay que reescribir el `.env` del servidor? | **No** (para este fallo). |
| ¿Qué hay que hacer en el servidor? | **Registrar (o corregir) una fila `AppBuild` ACTIVE** en BD / panel admin. |
| ¿Por qué? | La APK usa **app-key (`t=4`)**. Con `APP_INSTALLATION_MODE=shadow` (o `enforce`) el enroll exige esa fila; si falta → **400 vacío** → sin `x-dp` → captcha no carga. |

---

## 1. Cambio obligatorio (servidor): AppBuild ACTIVE

### Qué hacer

Crear (o actualizar a `ACTIVE`) un registro **`AppBuild`** con la tupla exacta del APK instalado:

| Campo | Valor |
| --- | --- |
| `packageId` | `cu.cupet.isp.kmcerocliente` |
| `channel` | `direct` (es `EXPO_PUBLIC_APP_CHANNEL` del perfil production / production-apk; **no** el canal EAS Update `production-apk`) |
| `versionCode` | El del binario instalado (p. ej. el `vc=` del Alert de captcha) |
| `certSha256` | SHA-256 del certificado de firma del **mismo** APK (64 hex minúsculas) |
| `status` | `ACTIVE` |
| `bootstrapKid` | Opcional; si se fija, debe coincidir con el kid del binario (suele ser `legacy` si el keyring solo tiene `OFFICIAL_APP_HMAC_KEY`) |

**Dónde:** panel admin KM CERO → `/dashboard/admin/security` → pestaña App builds, o `POST /api/admin/security/app-builds` (sesión admin).

**Cómo sacar `certSha256` (sin secretos):**

```powershell
keytool -printcert -jarfile .\kmcerocliente.apk
```

Línea SHA256 → quitar `:` → minúsculas. Alternativa: fingerprints Android en `eas credentials` del keystore del perfil.

### Por qué hay que hacerlo

1. Con `APP_INSTALLATION_MODE` distinto de `off`, el GET attest responde `purpose: installation-enrollment`.
2. La APK nativa elige **app-key** (`register` + Keystore), no el fallback hmac de Expo Go.
3. En API, `registerAppInstallation` (`lib/attestation/app-installation.ts`) hace `findUnique` por `(packageId, certSha256, versionCode, channel)` y exige `status === ACTIVE`.
4. Si no hay fila ACTIVE → reason `installation_build_not_active` → el handler de attest responde **HTTP 400 con cuerpo vacío**.
5. Sin device-pass (`x-dp`) el cliente no puede completar el flujo previo al SVG de captcha → Alert de “no se pudo cargar el captcha”.

Eso **no** se arregla cambiando keys de transporte ni forzando la APK a app-hmac en producción.

### Qué no hace falta por este punto

- Redeploy solo por AppBuild (es fila en BD).
- Rebuild de la APK solo por AppBuild (salvo que cambies cert o `versionCode` del binario).
- Apagar `APP_INSTALLATION_MODE` o bajar a `off` “para que funcione” (debilita el modelo de identidad instalacional).

---

## 2. Cambios en `.env` del servidor

### 2.1 Para desbloquear el captcha de la APK cliente: **ninguno obligatorio**

Tras revisar el `.env` de servidor en uso (nombres, no valores), el bloque relevante para app-key ya está coherente con el código:

| Variable | Estado esperado para este hotfix | Por qué no hay que tocarla ahora |
| --- | --- | --- |
| `APP_INSTALLATION_MODE` | Ya en `shadow` (o `enforce`) | Activa enrollment app-key; el fallo es la **fila** AppBuild, no el modo. |
| `APP_POP_ORIGIN` | Origen canónico de prod (mismo que la app) | Ya alineado con PoP; no es la causa del 400 por build ausente. |
| `APP_LEGACY_HMAC_MODE` | `accept` | Permite hmac legacy / transición; la APK prod igual prefiere app-key. |
| `APP_KEY_ATTESTATION_POLICY` | `optional` | Correcto mientras no haya verificación hardware completa. |
| `OFFICIAL_APP_HMAC_KEY` | Presente | Alimenta kid `legacy` en el keyring; basta si la APK usa ese kid. |
| `OFFICIAL_APP_HMAC_CURRENT_KID` / `_KEY` | Pueden faltar | Solo necesarios si el binario firma bootstrap con un kid distinto de `legacy`. |
| `OFFICIAL_APP_PACKAGE_ID` | Incluye el package del cliente | Ya listado; AppBuild igual exige la tupla completa. |
| `OPAQUE_*` / `NEXT_PUBLIC_TRANSPORT_*` / wrap | Presentes | Si el Alert muestra keys de transporte OK / no es `phase=meta`, no son el cuello de botella. |

**Conclusión:** no hay un “parche de muchas líneas” en `.env` para este incidente. El trabajo de servidor es **datos (AppBuild)**, no reconfiguración masiva de entorno.

### 2.2 Ajustes opcionales de higiene (después del hotfix)

Solo cuando ops lo decida; **no** sustituyen el registro de AppBuild:

| Cambio | Por qué | Cuándo |
| --- | --- | --- |
| Poner `APP_ATTEST_DEV_BYPASS=off` (y retirar token de bypass) | Hoy puede estar `on` para APK despachadores / pruebas. La app cliente oficial no debe depender de bypass. Dejarlo `on` en prod amplia superficie. | Cuando despachadores ya no lo necesiten. |
| Añadir el `certSha256` del APK cliente a `OFFICIAL_APP_CERT_SHA256` (CSV) si aún no está | Refuerza allowlist del camino **app-hmac** / checks legacy. **No** reemplaza AppBuild para app-key. | Si el fingerprint del APK firmado no está en el CSV. |
| Subir `APP_INSTALLATION_MODE` de `shadow` a `enforce` | Endurece PoP en requests; no es requisito para que el enroll + captcha funcionen tras AppBuild. | Tras validar tráfico real con AppBuild ACTIVE. |

### 2.3 Qué **no** hacer en el servidor por este fallo

- No forzar a la APK cliente a vivir solo con `app-hmac` en prod (bypass de AppBuild).
- No poner `APP_INSTALLATION_MODE=off` solo para “hacer pasar” el captcha.
- No rotar HMAC / transporte / wrap “por si acaso” si el Alert ya indica meta/keys OK y attest 400 en `mode=t4`.
- No confundir canal EAS Update `production-apk` con `AppBuild.channel` (debe ser `direct`).

---

## 3. Orden de trabajo recomendado (ops)

1. Obtener del APK instalado: `versionCode`, `certSha256`, confirmar `packageId` y `channel=direct`.
2. Crear `AppBuild` ACTIVE en admin.
3. Reprobar login → captcha en la APK (sin rebuild solo por el paso 2).
4. Si sigue fallando con keys OK: contrastar prefijo `cert=` / `vc=` del Alert con la fila creada (typo hex, channel mal, versionCode distinto).
5. Solo si aparece `phase=meta` o keys transporte/HMAC en `0`: entonces sí revisar vars EAS del **cliente** y/o redeploy; eso es checklist secundario de la guía v0.2.0, no este `.env` como causa primaria.
6. Planificar apagado de `APP_ATTEST_DEV_BYPASS` cuando despachadores lo permitan.

---

## 4. Evidencia en código (referencia)

| Pieza | Rol |
| --- | --- |
| `tienda-virutal/lib/attestation/app-installation.ts` | `findUnique` + `status !== ACTIVE` → deny |
| `tienda-virutal/lib/fingerprint/attest-handlers.ts` | Deny app-key → 400 vacío; GET con mode ≠ off → `installation-enrollment` |
| `tienda-virutal/lib/attestation/hmac-keyring.ts` | `OFFICIAL_APP_HMAC_KEY` → kid `legacy` |
| `kmcero-app/src/api/attest.ts` | APK nativa → app-key; Expo Go → app-hmac |
| `kmcero-app/eas.json` | `production-apk` hereda `EXPO_PUBLIC_APP_CHANNEL=direct` |

---

## 5. Criterio de éxito

- Attest app-key en la APK deja de responder 400 vacío por build ausente.
- Se emite `x-dp` (`t=4`).
- El modal de captcha carga el SVG.
- El `.env` del servidor **no** necesitó un cambio masivo para alcanzar ese estado; el cambio efectivo fue **autorizar el build en BD**.
