# 7. Variables de entorno — attest → captcha → login (y Google)

Inventario verificado contra el código del backend (`lib/fingerprint/**`, `lib/attestation/**`, `lib/human-pass/**`, `lib/auth-jwt.ts`, `lib/captcha/**`, `app/api/captcha/**`, `app/api/auth/google/**`, `lib/graphql/opaque-alias-transport.ts`, resolvers de auth) y contra `.env.local.example` / la guía Expo (`03`, `05`, `06`). Sirve para configurar **solo** lo que el flujo oficial necesita: bootstrap `meta`, atestación (`app-hmac` / `app-key` + PoP), captcha SVG, login GraphQL (`x9f2a`) y, si aplica, `POST /api/auth/google`.

**Convención de obligatoriedad**

| Etiqueta | Significado |
| --- | --- |
| **Obligatoria** | Sin ella el flujo falla o el servidor no puede firmar/verificar tokens |
| **Recomendada** | Hace falta para prod-like / anti-abuso; el código tiene fallback o default |
| **Solo-dev** | Nunca en producción; facilita pruebas locales |
| **Opcional (Google)** | Solo si activas login con Google |

---

## Tabla maestra

### Backend (Next.js / servidor)

| Variable | Obligatoriedad | Para qué | Notas / coincidencias |
| --- | --- | --- | --- |
| `JWT_SECRET` | **Obligatoria** | Firma del JWT de sesión (`lib/auth-jwt.ts`); fallback de `DEVICE_PASS_SECRET`, `HUMAN_PASS_SECRET`, `CAPTCHA_HMAC_SECRET`, `OPAQUE_ALIAS_SECRET` | TTL de sesión **fijo `24h`** en código; ver mitos abajo |
| `DEVICE_PASS_SECRET` | Recomendada | Firma del JWT `x-dp` (attest) | Si falta, usa `JWT_SECRET`. **No** está en `.env.local.example` pero sí en código (`lib/fingerprint/server.ts`) |
| `DEVICE_PASS_TTL_SEC` | Recomendada | TTL del `x-dp` (default `3600`, mínimo efectivo `60`) | Attest |
| `HUMAN_PASS_SECRET` | Recomendada | Firma del JWT `x-cs` emitido en login / Google / renew | Si falta, usa `JWT_SECRET` |
| `HUMAN_PASS_MODE` | Recomendada | Exige `x-cs` en operaciones de carrito (`enforce`/`off`; default prod = on) | Post-login; no cambia el TTL del pase |
| `HUMAN_PASS_LOGIN_TTL_SEC` | Recomendada | TTL base del `x-cs` al login (fallback env si no hay override Redis) | Cadencia re-login |
| `HUMAN_PASS_RELOGIN_DECAY` | Recomendada | `off` \| `shadow` \| `enforce` — decae TTL si hay re-login abusivo | Preferible override en panel Seguridad |
| `HUMAN_PASS_RELOGIN_DECAY_STEPS` | Recomendada | Pasos de TTL (ej. `1200,600,300`) | Junto a `HUMAN_PASS_RELOGIN_DECAY` |
| `HUMAN_PASS_RELOGIN_DECAY_WINDOW_SEC` | Recomendada | Ventana de la cadencia (default `86400`) | |
| `HUMAN_PASS_BUDGET_MODE` | Opcional (flujo extendido) | Gate de presupuesto de `x-cs` | Tras login, carrito |
| `HUMAN_PASS_BUDGET_MAX` | Opcional | Acciones por ventana (default `20`) | |
| `HUMAN_PASS_BUDGET_WINDOW_SEC` | Opcional | Ventana del budget (default `3600`) | |
| `FINGERPRINT_MODE` | **Obligatoria** en prod-like | `off` \| `shadow` (default) \| `enforce` — sin `x-dp` válido corta captcha (salvo `purpose=login`) y ops sensibles | Override posible vía Redis/panel. **Falta en `.env.local.example`**; el código la lee (`lib/fingerprint/enforce.ts`) |
| `OFFICIAL_APP_UA` | **Obligatoria** (app oficial) | Substring del `User-Agent` que clasifica cliente como `app` (`c=2`) | El UA del cliente debe **contener** este valor **y** parecer Chrome; debe coincidir con `EXPO_PUBLIC_OFFICIAL_UA_TOKEN` |
| `OFFICIAL_APP_HMAC_KEY` | Recomendada (legacy `app-hmac`) | Secreto HMAC allowlist para attest `app-hmac` | También entra al keyring como `kid=legacy`. **No** listada en el bloque principal de `.env.local.example` (sí en keyring/código) |
| `OFFICIAL_APP_PACKAGE_ID` | Recomendada (legacy) | Allowlist CSV de `packageId` en `app-hmac` | Si está vacía, no filtra por paquete. **No** en `.env.local.example` |
| `OFFICIAL_APP_CERT_SHA256` | Recomendada (legacy) | Allowlist CSV de fingerprints de firma APK | Hex; se normaliza. **No** en `.env.local.example` |
| `OFFICIAL_APP_HMAC_CURRENT_KID` | Recomendada (`app-key`) | Kid actual del bootstrap HMAC | Par con `OFFICIAL_APP_HMAC_CURRENT_KEY` |
| `OFFICIAL_APP_HMAC_CURRENT_KEY` | Recomendada (`app-key`) | Secreto del kid actual | Enrollment `app-key` / PoP |
| `OFFICIAL_APP_HMAC_PREVIOUS_KID` | Recomendada (rotación) | Kid anterior durante transición | Par con `PREVIOUS_KEY` |
| `OFFICIAL_APP_HMAC_PREVIOUS_KEY` | Recomendada (rotación) | Secreto del kid anterior | |
| `APP_LEGACY_HMAC_MODE` | Recomendada | `accept` (default) \| `shadow` \| `deny` — aceptación de attest `app-hmac` | Con `deny`, solo queda vía `app-key` |
| `APP_INSTALLATION_MODE` | **Obligatoria** según vía | `off` (default) \| `shadow` \| `enforce` — identidad por instalación + PoP `t=4` | `enforce` exige Redis + `APP_POP_ORIGIN` fijo |
| `APP_KEY_ATTESTATION_POLICY` | Recomendada | `optional` (default) \| `off` \| `required-hardware` | Play Integrity es stub; en Cuba suele ir `optional` |
| `APP_POP_ORIGIN` | **Obligatoria** si PoP `enforce` | Origen exacto en el canonical `KM-CERO-POP/1` | Debe coincidir con `EXPO_PUBLIC_POP_ORIGIN` del cliente. Si falta en `enforce` → `pop_origin_not_configured`. Si no hay env y modo no es enforce, usa `url.origin` de la petición |
| `APP_POP_CLOCK_SKEW_SEC` | Recomendada | Tolerancia de reloj PoP (default `90`) | PoP |
| `APP_POP_REPLAY_TTL_SEC` | Recomendada | TTL anti-replay de nonces PoP (default `180`) | PoP |
| `CAPTCHA_HMAC_SECRET` | Recomendada | Firma/sello del captcha SVG | Fallback: `JWT_SECRET` → `NEXTAUTH_SECRET`; en prod sin secreto lanza error |
| `CAPTCHA_TTL_SEC` | Recomendada | Ventana del desafío SVG (60–600 s; default `120`) | Captcha |
| `CAPTCHA_DEV_EXPOSE_ANSWER` | **Solo-dev** | Si `=1` y `NODE_ENV≠production`, la respuesta JSON incluye `devAnswer` | Nunca en prod |
| `OPAQUE_ALIAS_ROTATE` | Recomendada | `on` \| `off` — rutas/keys de attest/captcha/login rotan vía `/api/client/meta` | Con `on`, paths canónicos responden `404` vacío |
| `OPAQUE_ALIAS_ROTATE_SEC` | Recomendada | Período de rotación (mín. `60`; default `21600`) | |
| `OPAQUE_ALIAS_GRACE_SEC` | Recomendada | Gracia del período anterior (default `900`) | |
| `OPAQUE_ALIAS_SECRET` | Recomendada | Semilla de derivación de alias | Fallback: `HUMAN_PASS_SECRET` → `JWT_SECRET` |
| `OPAQUE_PAYLOAD_ENCRYPTION` | Recomendada | `on` (default) \| `off` — cifrado `w0.` de `{ p }` | Debe alinearse con el cliente (web: `NEXT_PUBLIC_OPAQUE_PAYLOAD_ENCRYPTION`) |
| `NEXT_PUBLIC_OPAQUE_PAYLOAD_ENCRYPTION` | Recomendada (web) | Misma semántica para el bundle web | Expo implementa `w0` en JS propio; no usa esta var |
| `APP_ATTEST_DEV_BYPASS` | **Solo-dev** | `on` omite attest real (y en login de despachadores, captcha/`x-dp`) | Debe estar `off` en prod |
| `APP_ATTEST_DEV_BYPASS_TOKEN` | **Solo-dev** | Token compartido header/campo bypass | Coincide con `EXPO_PUBLIC_DEV_BYPASS_TOKEN` solo en pruebas |
| `APP_ATTEST_DEV_BYPASS_FIELD` | **Solo-dev** | Nombre del campo body (default `kmDevAttest`) | |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | **Opcional (Google)** | Audience del ID token / access token en `POST /api/auth/google` | Sin ella el endpoint responde `503` |
| `BLOCKED_USER_AGENTS` | Recomendada | Substrings bloqueados (default `okhttp,Dart`; `off` desactiva) | Middleware `403` vacío si el UA coincide |
| `NEXT_PUBLIC_APP_URL` | Recomendada | URL pública de la app (correos, callbacks, health) | **No** es el fallback de PoP en código (`request-pop` usa `APP_POP_ORIGIN` o `url.origin`); la guía 05 menciona `NEXT_PUBLIC_APP_URL` como ejemplo de origen, no como lectura directa de PoP |
| `PLAY_INTEGRITY_ENABLED` | Opcional / stub | Si `=on` activa el stub de Play Integrity | Hoy no valida CRL real |
| `RECAPTCHA_SECRET_KEY` | Opcional (web / mutaciones) | reCAPTCHA clásico servidor | Login app oficial usa **SVG captcha**, no este. App con `dp=app` suele exenta de `RECAPTCHA_MUTATIONS` |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | Opcional (web) | Site key clásica | |
| `RECAPTCHA_ENTERPRISE_PROJECT_ID` | Opcional (APK Enterprise) | Proyecto GCP | Si la app envía Enterprise |
| `RECAPTCHA_ENTERPRISE_SITE_KEY` | Opcional | Site key Enterprise | |
| `RECAPTCHA_ENTERPRISE_SERVICE_ACCOUNT_JSON` | Opcional | JSON de service account | |
| `RECAPTCHA_ENTERPRISE_MIN_SCORE` | Opcional | Score mínimo (default `0.4`) | |
| `RECAPTCHA_MUTATIONS` / `RECAPTCHA_MUTATIONS_MODE` | Opcional | Gate reCAPTCHA en addToCart/createOrder/pay | Post-login; app oficial exenta con `dp=app` |
| `JWT_EXPIRES_IN` | **No usable para sesión** | Aparece en `.env.local.example` | **No** la lee `signAuthJwt`; ver mitos |
| `NODE_ENV` | Sistema | Influye en captcha secret fallback, `CAPTCHA_DEV_EXPOSE_ANSWER`, defaults de modos | |

> **Allowlist ausente en `.env.local.example`:** el código usa `OFFICIAL_APP_HMAC_KEY`, `OFFICIAL_APP_PACKAGE_ID`, `OFFICIAL_APP_CERT_SHA256` y `FINGERPRINT_MODE` aunque el example no las documente en el bloque de instalación. Debes definirlas en el entorno real si usas `app-hmac` o `FINGERPRINT_MODE=enforce`.

---

### Expo APK / EAS (`EXPO_PUBLIC_*`)

Fuente: propuesta de implementación en `03-implementacion-expo-nucleo.md` / `04-…-nativos.md` y coherencia con `05-entornos-red-y-cambios-backend.md`. Estas variables se inyectan en el bundle JS (no son secretos).

| Variable | Obligatoriedad | Para qué | Notas / coincidencias |
| --- | --- | --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | **Obligatoria** | Base HTTPS/HTTP del backend | Emulador Android: `http://10.0.2.2:3000`; prod: `https://www.kmcero.cu` |
| `EXPO_PUBLIC_POP_ORIGIN` | **Obligatoria** si PoP `t=4` | Origen firmado en PoP | **Debe ser idéntico** a `APP_POP_ORIGIN` del servidor |
| `EXPO_PUBLIC_OFFICIAL_UA_TOKEN` | **Obligatoria** | Token embebido en `User-Agent` | **Debe coincidir** (como substring) con `OFFICIAL_APP_UA` del backend |
| `EXPO_PUBLIC_APP_CHANNEL` | Recomendada | Canal enviado en enrollment (`dev` / `staging` / `direct`…) | Debe existir `AppBuild` ACTIVE con ese `channel` si `APP_INSTALLATION_MODE≠off` |
| `EXPO_PUBLIC_ENABLE_TLS_PINNING` | Recomendada (prod) | `true` activa pinning en Development Build | `false` en emulador/túneles |
| `EXPO_PUBLIC_SENTRY_DSN` | Opcional | Telemetría cliente | No afecta attest/login |
| `EXPO_PUBLIC_DEV_BYPASS_TOKEN` | **Solo-dev** | Token de bypass de attest/login | Solo si servidor tiene `APP_ATTEST_DEV_BYPASS=on` + mismo token |
| `EXPO_PUBLIC_DEV_APP_HMAC` | **Solo-dev** | Fallback HMAC cuando no hay Keystore nativo (Expo Go) | Mismo secreto que `OFFICIAL_APP_HMAC_KEY` / current key en pruebas |
| `EXPO_PUBLIC_DEV_CERT_SHA256` | **Solo-dev** | Cert declarado en fallback JS | Debe estar en allowlist `OFFICIAL_APP_CERT_SHA256` o en `AppBuild` |

**Google en Expo:** el cliente obtiene un ID token con Google Sign-In / `expo-auth-session` y lo envía a `POST /api/auth/google` como `credential`. El **Client ID de OAuth** debe ser el mismo que valida el backend (`NEXT_PUBLIC_GOOGLE_CLIENT_ID`). La guía no define un `EXPO_PUBLIC_GOOGLE_*` propio: configúralo en el SDK nativo / consola de Google, no como secreto de servidor.

---

### Constantes en código (no son env)

| Nombre | Valor / comportamiento | Dónde | Para qué |
| --- | --- | --- | --- |
| `OPAQUE_ALIAS_TRANSPORT_KEY` | `'a7Kq2Z0pR9mT4wX1nJ6bV3sD'` | `lib/graphql/opaque-alias-transport.ts` (y espejo en `APP_ENV` Expo de la guía) | Descifrar `{ p }` de `GET /api/client/meta`. **No es secreto**; solo ofuscación de transporte |
| `HUMAN_PASS_TTL_SEC` | `3600` (constante exportada) | `lib/human-pass/server.ts` | TTL por defecto de `x-cs` si no pasas `expiresInSec`. **No** existe como `process.env.HUMAN_PASS_TTL_SEC` usable |
| JWT de sesión | `expiresIn: '24h'` hardcodeado | `lib/auth-jwt.ts` → `signAuthJwt` | Login GraphQL y Google usan esto; ignora `JWT_EXPIRES_IN` del example |

---

## Mínimo para que funcione en Android (prod-like)

Lista corta **imprescindible** (vía `app-hmac` legacy o `app-key` + PoP, sin bypass):

**Backend**

1. `JWT_SECRET`
2. `FINGERPRINT_MODE=enforce` (o `shadow` solo mientras calibra)
3. `OFFICIAL_APP_UA` (mismo token que el APK)
4. Allowlist HMAC: `OFFICIAL_APP_HMAC_KEY` + `OFFICIAL_APP_PACKAGE_ID` + `OFFICIAL_APP_CERT_SHA256` **o** keyring `OFFICIAL_APP_HMAC_CURRENT_KID` / `CURRENT_KEY` (+ fila `AppBuild` ACTIVE)
5. `APP_INSTALLATION_MODE` (`off` solo si aún usas solo `app-hmac`; `shadow`/`enforce` para `t=4`)
6. `APP_POP_ORIGIN=https://www.kmcero.cu` (obligatoria en `enforce`)
7. `OPAQUE_ALIAS_ROTATE=on` (si prod ya rota; el cliente debe usar `meta`)
8. `BLOCKED_USER_AGENTS` con `okhttp,Dart` (o default)
9. Secretos de captcha/`x-cs`/`x-dp`: al menos `JWT_SECRET` como fallback; ideal `CAPTCHA_HMAC_SECRET`, `HUMAN_PASS_SECRET`, `DEVICE_PASS_SECRET` dedicados
10. `APP_ATTEST_DEV_BYPASS=off` y sin `CAPTCHA_DEV_EXPOSE_ANSWER`

**Expo (EAS production)**

1. `EXPO_PUBLIC_API_BASE_URL=https://www.kmcero.cu`
2. `EXPO_PUBLIC_POP_ORIGIN=https://www.kmcero.cu` (= `APP_POP_ORIGIN`)
3. `EXPO_PUBLIC_OFFICIAL_UA_TOKEN` (= substring de `OFFICIAL_APP_UA`)
4. `EXPO_PUBLIC_APP_CHANNEL` alineado con `AppBuild.channel`
5. `EXPO_PUBLIC_ENABLE_TLS_PINNING=true`
6. Constante `OPAQUE_ALIAS_TRANSPORT_KEY` embebida (igual que el servidor)
7. Sin `EXPO_PUBLIC_DEV_*` en el binario de distribución

**Si usas Google:** `NEXT_PUBLIC_GOOGLE_CLIENT_ID` en backend + mismo Client ID en el SDK de Google Sign-In de la app.

---

## Errores comunes de env

- **`EXPO_PUBLIC_POP_ORIGIN` ≠ `APP_POP_ORIGIN`** → PoP `t=4` falla con `403` vacío en `enforce` (canonical línea 3 distinta).
- **`EXPO_PUBLIC_OFFICIAL_UA_TOKEN` no contenido en `OFFICIAL_APP_UA` / UA sin Chrome** → attest puede clasificar `app`, pero el flujo web-like dispara sospecha / poison operativo.
- **`APP_INSTALLATION_MODE=enforce` sin `AppBuild` ACTIVE o sin `APP_POP_ORIGIN`** → enrollment / PoP opacos (`400`/`403`).
- **`OPAQUE_ALIAS_ROTATE=on` y el cliente llama rutas canónicas** (`/api/captcha`, `/api/client/attest`, …) → `404` vacío; hay que usar `paths[po[i]]` de `meta`.
- **Creer que `JWT_EXPIRES_IN=7d` alarga la sesión móvil** → el JWT sigue caducando a las **24 h**; o que `HUMAN_PASS_TTL_SEC` se pueda poner en `.env` → es constante en código.

---

## Mitos de guías / examples anteriores

1. **`HUMAN_PASS_TTL_SEC` no es una variable de entorno usable.** En `lib/human-pass/server.ts` es `export const HUMAN_PASS_TTL_SEC = 60 * 60`. El TTL efectivo al login puede acortarse con `HUMAN_PASS_LOGIN_TTL_SEC`, decay de re-login o `expiresInSec` en código; no con un env llamado `HUMAN_PASS_TTL_SEC`.

2. **`JWT_EXPIRES_IN` del `.env.local.example` no manda el JWT de sesión.** `signAuthJwt` firma siempre con `{ expiresIn: '24h' }`. Cambiar `JWT_EXPIRES_IN=7d` en el env **no** alarga la sesión de login/Google.

---

## Fuentes verificadas

| Fuente | Uso en este doc |
| --- | --- |
| `lib/fingerprint/server.ts`, `enforce.ts`, `attest-handlers.ts`, `attest-alias-map.ts` | `x-dp`, `FINGERPRINT_MODE`, alias attest |
| `lib/attestation/app-hmac.ts`, `hmac-keyring.ts`, `app-installation.ts`, `request-pop.ts`, `dev-bypass.ts` | Allowlist, keyring, PoP, bypass |
| `lib/human-pass/server.ts`, `lib/security/risk/human-pass-relogin-config.ts` | `x-cs`, mitos TTL |
| `lib/auth-jwt.ts`, `app/api/auth/google/route.ts` | JWT 24h, Google Client ID |
| `lib/captcha/svg-captcha-store.ts`, `app/api/captcha/route.ts` | Captcha SVG + `CAPTCHA_DEV_EXPOSE_ANSWER` |
| `lib/graphql/opaque-alias-transport.ts`, `lib/altcha/opaque-payload-encryption.ts` | Constante transport + flags cifrado |
| `.env.local.example` | Comentarios oficiales + huecos (allowlist / `FINGERPRINT_MODE`) |
| `docs/app-oficial-expo/03…`, `05…`, `06…` | `EXPO_PUBLIC_*`, checklist prod, PoP/UA |
