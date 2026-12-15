# Seguridad — mecanismos web y cómo los implementa la app

[Índice](../../../../../../informacion/2026/12/11/guias/v0.0.1/README.md) · [API](../../../../../../informacion/2026/12/11/guias/v0.0.1/02-api-rest.md) · [GraphQL](../../../../../../informacion/2026/12/11/guias/v0.0.1/03-graphql.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md) · [Matriz paridad](../../../../../../informacion/2026/12/11/guias/v0.0.1/09-matriz-paridad-web-app.md)

---

## Resumen

La app oficial debe parecer un **navegador legítimo** + demostrar **identidad de instalación** para no caer en *poison operativo* (stock falso OUT, delays GraphQL, carrito inflado). Además debe aplicar los **mismos gates buyer** que la web (captcha modal, email, CI, announcements): paridad total, no un cliente “light”.

| Mecanismo | Web / backend | App (`kmcero-app`) |
| --- | --- | --- |
| JWT sesión | Cookie HttpOnly + Bearer | SecureStore JWT (`secureStorage`) |
| Device pass `x-dp` | Attest | `src/api/attest.ts` |
| PoP | Headers si t=4 | `src/security/pop.ts` + keystore nativo |
| Human pass `x-cs` | Login + renew | SecureStore + renew path |
| Meta / aliases | `/api/client/meta` | `metaStore.ts` |
| Cifrado w0 | Opaque envelopes | `src/security/crypto/w0*.ts` |
| ALTCHA PoW | sync challenge | `src/security/crypto/altcha.ts` |
| UA oficial | Middleware bloquea okhttp/dart | `OFFICIAL_USER_AGENT` en `config.ts` |
| Captcha SVG | `/api/captcha` + **modal** auth web | `auth.fetchCaptcha` — UX modal = **P1.5** |
| Catalog gate | `assert-catalog-viewer` | `requireLoginForShop()` |
| Email / CI gates | Banner + `buyer-identity-card-gate` | **P5** (obligatorio) |
| Announcements | `site-announcement-gate` | **P5.3** (obligatorio) |
| TLS pinning | — | Plugins + `EXPO_PUBLIC_TLS_*` |
| Bootstrap HMAC | Allowlist AppBuild | EAS secret nativo `KMCERO_BOOTSTRAP_HMAC` |

---

## JWT / sesión

- Login/registro (opaco) o Google emiten **JWT HS256** (~24 h) con `authVersion`.
- Web: `POST /api/auth/session` con `{ token }` → cookie (`app/api/auth/session/route.ts`).
- App: guarda `token` + `humanPass` en **expo-secure-store**; Authorization Bearer en GraphQL/REST.
- Logout: `DELETE /api/auth/session` (evita penalty de re-login) + clear SecureStore (`auth.logout`).
- Cambio de password incrementa `authVersion` → JWT viejos inválidos.
- **Refresh token:** propuesta (`POST /api/auth/refresh`); flag `EXPO_PUBLIC_ENABLE_AUTH_REFRESH`. No existe garantía en prod.

---

## Device pass (`x-dp`) y attest

1. App obtiene meta.
2. Attest HMAC (`app-hmac`) y/o `app-key` con certificado de firma + package id.
3. Servidor emite JWT `x-dp` (`t=3` o `t=4`).
4. Todas las rutas sensibles llevan header `x-dp`.

**Secretos:** `KMCERO_BOOTSTRAP_HMAC` / kid **solo** nativo EAS — **prohibido** en `EXPO_PUBLIC_*` (ver `.env.example`).

Bypass attest: **desactivado en código** (`ENABLE_ATTEST_BYPASS = false`). No usar tokens DEV en producción.

Identidad publicable:

```
EXPO_PUBLIC_APP_PACKAGE_ID=cu.cupet.isp.kmcerocliente
EXPO_PUBLIC_APP_VERSION_NAME / _CODE / _CHANNEL
EXPO_PUBLIC_OFFICIAL_UA_TOKEN
```

---

## Proof-of-Possession (PoP)

Si `x-dp` es **t=4** y el servidor exige instalación:

- Canonical firmado `KM-CERO-POP/1` con origen `EXPO_PUBLIC_POP_ORIGIN` (= `APP_POP_ORIGIN` server).
- Headers: `x-dp-ts`, `x-dp-nonce`, `x-dp-content-sha256`, `x-dp-proof`.
- Clave EC P-256 no exportable: módulo `kmcero-keystore` + `src/security/appKey.ts` / `pop.ts`.

Sin PoP correcto → 403 / denial opaco.

---

## Human-pass (`x-cs`)

- Emitido en login/registro como `humanPass`.
- Header `x-cs` en sync, purchase-intent, pay, addToCart/createOrder.
- También es **material de cifrado** w0 para esas operaciones.
- Renovación: `POST` path `humanPassRenew` (puede pedir captcha).
- TTL base ~3600 s (documentado en guía web; no confundir con JWT 24 h).

---

## Captcha / Turnstile / Altcha {#captcha-gates}

| Tipo | Uso |
| --- | --- |
| **SVG captcha** | Login, register, forgot, human-pass renew — `GET captcha?purpose=` |
| **ALTCHA PoW** | Tras `sync`: PBKDF2 challenge one-shot → `cx` cifrado con x-cs antes de carrito/pago |
| **Turnstile** | Web: en el **mismo Dialog** de login/registro si `isTurnstileClientConfigured()`. Backend (`assert-human-challenge.ts`): si hay claves de servidor y op es login/register, **exige** `turnstileToken` además del SVG. App hoy: **sin** Turnstile. No inventar Turnstile nativo salvo exigencia explícita al cliente app. |

### UX login/registro (paridad web) — Punto 1.5

| | Web | App hoy | Target |
| --- | --- | --- | --- |
| Dónde | `Dialog` tras submit (`app/login/page.tsx`, `app/registro/page.tsx`) | Embebido en form (`LoginScreen` / `RegisterScreen`) | Modal grande tras «Iniciar sesión» / «Crear cuenta» |
| Qué | SVG + Turnstile si configurado | Solo SVG | SVG; Turnstile solo si el backend lo exige a la app |

Recuperar password: web y app mantienen captcha **en el formulario** (no es el target del modal).

Detalle: [06-flujos-buyer.md#captcha-modal](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md#captcha-modal).

---

## User-Agent y headers “browser”

`src/api/config.ts`:

- UA Chrome-like + `OFFICIAL_APP_UA/<version>`
- Prohibido: `okhttp`, `dart`, tokens WebView `; wv)`
- `Sec-Fetch-*`, `sec-ch-ua*` coherentes

Backend middleware / risk: sin esto → clasificación sospechosa → **poison**.

---

## Catalog auth {#catalog-auth}

Web (`lib/shop/assert-catalog-viewer.ts`):

```ts
// Pseudológica
if (!PUBLIC_SHOP_ENABLED && !userId) throw UNAUTHENTICATED('Inicia sesión para ver el catálogo.')
```

App Punto 1:

- `requireLoginForShop()` default **true**
- Override solo con `EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP=false|0|off` si el backend tiene vitrina pública
- Boot anónimo → pantalla `login` (`src/auth/guards.ts`)

---

## Email verified + CI gate + announcements {#email-ci-gates}

Gates buyer **activos en web** ⇒ **obligatorios en app** (Punto 5 del plan; no “gaps al final”).

### Email verified — P5.1

- `User.emailVerified`: muchas mutaciones de compra exigen verificación.
- Web: `components/email-verification-banner.tsx` + checks en producto/carrito.
- App: `AuthContext` / `guards` / queries ya condicionan por `emailVerified` en varios sitios; falta UX banner/bloqueo paridad.

### Carnet de identidad (CI) — P5.2

- `User.identityCard`: obligatorio para buyer en web.
- Web: `components/buyer-identity-card-gate.tsx` — modal no descartable; mutation `setBuyerIdentityCard`; alternativa logout.
- App: **sin UI CI** al documentar.
- Remote verify CI (servidor): `SystemConfig.buyerIdentityRemoteVerifyEnabled` + FUC (`POST /api/fuc/lookup`).

### Avisos del sitio — P5.3

- Web: `components/site-announcement-gate.tsx` — `GET /api/announcements/active` + `POST .../ack`.
- App: endpoints en `src/api/endpoints.ts`; UI gate pendiente. **No opcional.**

Ver [06#gates-buyer](../../../../../../feature/2026/12/11/guias/v0.0.1/06-flujos-buyer.md#gates-buyer) · [matriz](../../../../../../informacion/2026/12/11/guias/v0.0.1/09-matriz-paridad-web-app.md).

---

## Rate limits

- Redis + `lib/graphql/enforce-graphql-rate-limits.ts`
- Nginx buckets (web docs): cookie vs Bearer — **brecha conocida**: Bearer app puede caer en bucket más estricto (propuesta infra).
- App: `httpClient` **sin auto-retry** agresivo en 429 (tests `httpClient.noAutoRetry.test.ts`).

---

## Transport V2 / w2

Vars app: `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY`, `EXPO_PUBLIC_OPAQUE_WRAP_SALT`.

App compradora hoy: camino principal **meta + w0**. w2 documentado para cutover; no asumir enforce sin verificar `isTransportV2Enforce` en server.

---

## Variables de entorno críticas

### App (`EXPO_PUBLIC_*` → bundle)

Ver `.env.example` completo. Críticas para el plan:

| Variable | Efecto |
| --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | Host API |
| `EXPO_PUBLIC_POP_ORIGIN` | Firma PoP |
| `EXPO_PUBLIC_REQUIRE_LOGIN_FOR_SHOP` | Auth gate P1 |
| `EXPO_PUBLIC_ENABLE_GOOGLE_AUTH` + Client IDs | P10 |
| `EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY` | Descifrar meta |
| `EXPO_PUBLIC_OFFICIAL_UA_TOKEN` | UA |
| `EXPO_PUBLIC_ENABLE_TLS_PINNING` / `TLS_PINS` | Pinning Android |
| `EXPO_PUBLIC_ENABLE_PUSH_TOKEN_REGISTER` | Propuesta push |
| `EXPO_PUBLIC_PRIVACY_POLICY_URL` | P8 legales |

### Web (referencia; no van en la app)

| Variable | Efecto |
| --- | --- |
| `PUBLIC_SHOP_ENABLED` / equivalente | Catálogo anónimo |
| `OPAQUE_ALIAS_ROTATE` | Rotación paths/ops |
| `OPAQUE_ALIAS_TRANSPORT_KEY` | = bootstrap key cliente |
| `OFFICIAL_APP_UA` / HMAC / cert allowlist | Attest |
| `APP_INSTALLATION_MODE` | off / enforce PoP |
| `APP_POP_ORIGIN` | = POP_ORIGIN app |
| `JWT_SECRET`, `DEVICE_PASS_SECRET`, `HUMAN_PASS_SECRET` | Solo servidor |

**Nunca** embebir secretos de servidor en la app.

---

## Módulos app a tocar con cuidado

```
src/security/
  secureStorage.ts      # JWT, x-cs, x-dp, refresh?
  pop.ts / appKey.ts
  crypto/w0.ts, altcha.ts, transportKey.ts
  tlsPin.ts
  securityConfig.ts     # APP_ENV
src/api/
  httpClient.ts         # headers, PoP, errors
  attest.ts / metaStore.ts / transport.ts
src/auth/guards.ts
plugins/
  withBootstrapHmac.js, withSslPinning.js, withSecurityNetworkConfig.js
```

Al implementar puntos UI (2–10), **no debilitar** attest / UA / PoP. P1 ya exige no tocar seguridad al limpiar “modo desarrollo”.
