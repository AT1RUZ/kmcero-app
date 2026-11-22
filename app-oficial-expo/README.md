# Guía completa de conexión de la app oficial (Expo + React Native) con el backend de KM CERO

**Última revisión contra código real:** noviembre de 2026  
**Proyecto backend:** `market-places-cupet` (Next.js 16 App Router + Apollo GraphQL + Prisma/PostgreSQL + Redis + MinIO + `cupet-push-gateway`)  
**Aplicaciones móviles oficiales de referencia:**
- Comprador: `cu.cupet.isp.kmcerocliente`
- Despachador: `cu.cupet.isp.kmcerodespachador`

> **Convención de esta guía:** Todo lo marcado como **[EXISTENTE]** corresponde al código vivo inspeccionado en este repositorio. Todo lo marcado como **[PROPUESTA / NO IMPLEMENTADO TODAVÍA]** son diseños recomendados para completar la experiencia móvil con Expo + React Native sin romper la web ni debilitar la defensa anti-APKs abusivas.

---

## Mapa de documentos de la guía

| Archivo | Contenido principal |
| --- | --- |
| [`README.md`](./README.md) | **Sección 1:** Resumen, objetivo, glosario, diagrama de arquitectura Mermaid y matriz de lo existente vs. propuesta. |
| [`01-inventario-api-rest-graphql.md`](./01-inventario-api-rest-graphql.md) | **Sección 2:** Inventario completo de endpoints REST, SSE y operaciones GraphQL (métodos, rutas, auth, headers, payloads, errores). |
| [`02-autenticacion-sesion-e-identidad-app.md`](./02-autenticacion-sesion-e-identidad-app.md) | **Secciones 3 y 4:** Flujo de autenticación/sesión (web vs móvil) + identificación de la app oficial, anti-abuso y anti-poison. |
| [`03-implementacion-expo-nucleo.md`](./03-implementacion-expo-nucleo.md) | **Sección 5 (Parte A):** Proyecto Expo TypeScript listo para copiar: estructura, `app.config.ts`, `eas.json`, criptografía `w0`/ALTCHA, cliente HTTP/GraphQL, `SecureStore`, auth, router protegido y TanStack Query. |
| [`04-implementacion-expo-pantallas-y-nativos.md`](./04-implementacion-expo-pantallas-y-nativos.md) | **Sección 5 (Parte B):** Pantallas de ejemplo (Login SVG, Catálogo anti-poison, Carrito/Transfermóvil), subida de imágenes, SSE + `expo-notifications`, deep links, force-update, módulo nativo PoP/Keystore, Sentry e i18n. |
| [`05-entornos-red-y-cambios-backend.md`](./05-entornos-red-y-cambios-backend.md) | **Secciones 6 y 7:** Red en desarrollo (emulador, LAN, túneles, CORS, cleartext) + cambios concretos propuestos para este backend Next.js/Prisma/Nginx. |
| [`06-seguridad-testing-cicd-y-operacion.md`](./06-seguridad-testing-cicd-y-operacion.md) | **Secciones 8, 9 y 10:** Seguridad, modelo de amenazas, testing (Jest/MSW/Maestro), EAS CI/CD/OTA, troubleshooting, FAQ, checklist de producción y referencias del repo. |

---

## 1. Resumen, objetivo y arquitectura

### 1.1 Objetivo

Esta guía documenta de extremo a extremo cómo conectar una aplicación móvil oficial construida con **Expo + React Native (TypeScript)** contra el backend de **KM CERO / CUPET** (`https://www.kmcero.cu` / `https://kmcero.cu`), cubriendo:

1. **El protocolo real del servidor** (bootstrap `/api/client/meta`, rotación de alias y permutación `po[]`, atestación `app-hmac` y `app-key` con Android Keystore + Proof-of-Possession, `x-dp`, `x-cs`, sobre cifrado `w0.`, captcha SVG, ALTCHA PoW y `purchase-intent`).
2. **Cómo evita la app oficial quedar clasificada como APK abusiva** (evitar el *poison operativo* que devuelve `stockAvailabilityTier: "OUT"` falso, demoras artificiales en GraphQL de 3.5–12 s o conteos inflados de carrito).
3. **Implementación práctica en Expo/React Native** usando Development Builds (`expo-dev-client`), `expo-secure-store`, `@tanstack/react-query`, `expo-router` y módulo nativo (`expo-modules-api`) para claves no exportables.
4. **Brechas actuales del backend** (ausencia de refresh tokens, endpoint de versión mínima/force-update, push remoto FCM/APNs/Expo Push, soporte iOS en `AppBuild`, detección de `Bearer` en Nginx) junto con su propuesta exacta de implementación.

### 1.2 Glosario de conceptos del backend y móvil

| Término | Definición exacta en este proyecto |
| --- | --- |
| **`meta` (`/api/client/meta`)** | Endpoint bootstrap siempre accesible (aunque `OPAQUE_ALIAS_ROTATE=on`). Entrega `{ p }` cifrado con `OPAQUE_ALIAS_TRANSPORT_KEY`. Contiene `ops[]`, `paths[]`, `po[]`, `keys[]`, `sk[]`, `wk`, `wv`, `exp`. |
| **`ops[]`** | Array de 4 nombres de mutación GraphQL opacos en orden fijo (`OPAQUE_MUTATION_KINDS`): `[0]=login` (`x9f2a`), `[1]=register` (`x9f2b`), `[2]=addToCart` (`x3c8d`), `[3]=createOrder` (`x3c8e`). |
| **`paths[]` y `po[]`** | `paths[]` contiene 10 segmentos rotativos bajo `/api/client/{slot}` en orden **barajado**. `po[i]` indica la posición real en `paths[]` para el índice lógico `i` de `CLIENT_PATH_KINDS` (por ejemplo, `paths[po[6]]` es `captcha`). |
| **`x-dp` (*Device-Pass*)** | JWT firmado con `DEVICE_PASS_SECRET` (o `JWT_SECRET`) obtenido vía `POST attest`. Contiene `t=3` (legacy/web) o `t=4` (instalación `app-key`), clasificación `c` (`0=web`, `1=suspect`, `2=app`) y `a` (hash del `User-Agent`). |
| **PoP (*Proof-of-Possession*)** | Firma ECDSA P-256 por petición enviada en `x-dp-ts`, `x-dp-nonce`, `x-dp-content-sha256` y `x-dp-proof` cuando el `x-dp` es `t=4` y `APP_INSTALLATION_MODE` está activo. |
| **`x-cs` (*Human-Pass*)** | JWT emitido en login/registro (`humanPass`) o renovación (`/api/human-pass/renew`). TTL base de 1 hora (`3600 s`). Sirve **como autorización en header `x-cs` y como clave de cifrado `w0.`** para carrito, `sync`, `purchase-intent` y `pay`. |
| **Envelope opaco `{ e: { p, k } }`** | Contenedor de mutaciones GraphQL sensibles y endpoints REST `/api/client/*`. `p` es el JSON cifrado con formato `w0.<base64url>` (keystream XOR con SHA-256) o `w1.` (AES-GCM). En login/registro `k` es `svgCaptchaId`; tras login se usa `x-cs`. |
| **`cx` (ALTCHA PoW)** | Solución de prueba de trabajo `PBKDF2/SHA-256` (`cost: 800`, `counter: 60..180`) obtenida de `GET sync`, codificada en Base64 y cifrada nuevamente con `x-cs`. Es de **un solo uso**. |
| **`pi` (*Purchase Intent*)** | Ticket JWT de un solo uso (`t=7`, TTL `180 s`) emitido por `POST purchase-intent` para el par `(userId, productId, quantity)` antes de `addToCart`. |
| **`AppBuild` / `AppInstallation`** | Modelos Prisma de Fase 2. `AppBuild` registra builds oficiales autorizados (`packageId`, `certSha256`, `versionCode`, `channel`). `AppInstallation` registra cada instalación única con su clave pública SPKI P-256. |
| **Poison operativo (*Buyer Degrade*)** | Defensa anti-APKs abusivas en `lib/security/risk/apk-operational-poison.ts`. Devuelve `stockAvailabilityTier: "OUT"` falso, productos señuelo, retrasos de 3.5–12 s en GraphQL y conteos de carrito inflados a clientes sospechosos. |
| **Expo Dev Client** | Compilado nativo propio de la app Expo (`npx expo run:android` / EAS Build) necesario cuando se usan módulos nativos personalizados (Keystore EC P-256, pinning TLS, Foreground Service), a diferencia de **Expo Go**. |

---

### 1.3 Diagrama de arquitectura (Expo App ↔ Backend)

```mermaid
flowchart LR
  subgraph Mobile["App Oficial Expo + React Native"]
    UI["Pantallas Expo Router<br/>Login / Shop / Carrito / Pago"]
    TQ["TanStack Query +<br/>Offline NetInfo"]
    SEC["expo-secure-store<br/>(JWT, x-cs, x-dp)"]
    NAT["Expo Native Module<br/>Keystore EC P-256 / Secure Enclave<br/>+ TLS Pinning"]
    CRYPTO["Crypto JS/TS<br/>w0 XOR + ALTCHA PBKDF2 + Meta Cache"]
    SSE_C["Cliente SSE +<br/>expo-notifications"]
  end

  subgraph Edge["Infraestructura Edge"]
    NGX["Nginx Reverse Proxy<br/>TLS 1.2/1.3 · Rate Limit · IP Real"]
  end

  subgraph Backend["Backend tienda-virutal"]
    MW["Next.js Edge Middleware<br/>UA Block · Passive Headers · IP Guard"]
    CLIENT_API["/api/client/* (meta, attest,<br/>sync, purchase-intent, pay)"]
    GQL["/api/graphql (Apollo Server)<br/>Alias Rewrite · PoP · Resolvers"]
    REST["REST APIs<br/>auth, upload-image, media,<br/>transfermovil, announcements, fuc"]
    PGW["cupet-push-gateway (:8080)<br/>SSE /api/notifications/stream & ack"]
    CRON["cupet-cron Worker<br/>Cola CartReservation · Reconciliación TM"]
  end

  subgraph Data["Datos y Terceros"]
    PG[("PostgreSQL (Prisma)")]
    R_RL[("Redis Rate-Limit (:6379)")]
    R_DATA[("Redis Data/PubSub (:6380)")]
    MINIO[("MinIO S3 (:9000)")]
    TM["Transfermóvil / KmCero / FUC"]
  end

  UI --> TQ --> CRYPTO
  CRYPTO --> SEC
  CRYPTO --> NAT
  CRYPTO -->|"HTTPS + x-dp + x-cs + PoP + Sec-Fetch"| NGX
  SSE_C -->|"SSE Keep-Alive + Bearer"| NGX

  NGX --> MW
  NGX -->|"/api/notifications/*"| PGW
  MW --> CLIENT_API
  MW --> GQL
  MW --> REST

  CLIENT_API --> PG
  CLIENT_API --> R_DATA
  GQL --> PG
  GQL --> R_RL
  GQL --> R_DATA
  REST --> PG
  REST --> MINIO
  REST --> TM
  PGW --> R_DATA
  CRON --> PG
  CRON --> R_DATA
  CRON --> TM
```

---

### 1.4 Matriz resumen: lo que YA existe vs. lo que es PROPUESTA

| Área | Estado en el repo | Qué existe hoy | Qué falta / Propuesta |
| --- | --- | --- | --- |
| **Bootstrap & Aliases** | **[EXISTENTE]** | `GET /api/client/meta`, rotación `OPAQUE_ALIAS_ROTATE`, permutación `po[]`, `OPAQUE_ALIAS_TRANSPORT_KEY`. | Sin cambios requeridos en backend. |
| **Identidad APK (`app-hmac` y `app-key`)** | **[EXISTENTE]** | `GET/POST /api/client/attest`, `POST /api/client/installations/rotate`, modelos `AppBuild`, `AppInstallation`, `AppInstallationKey`, PoP EC P-256 (`t=4`). | Soporte iOS (`bundleId`/`App Attest`) y activación controlada en prod de `APP_INSTALLATION_MODE=enforce`. **[PROPUESTA]** |
| **Play Integrity / App Attest** | **[PARCIAL / STUB]** | `lib/attestation/play-integrity.ts` es un stub; `APP_KEY_ATTESTATION_POLICY=required-hardware` falla cerrado sin CRL Google. | Mantener `APP_KEY_ATTESTATION_POLICY=optional` para Cuba (Apklis/directo) y opcionalmente integrar Play Integrity / App Attest en builds de tiendas oficiales. **[PROPUESTA]** |
| **Autenticación JWT** | **[EXISTENTE]** | `x9f2a` (login), `x9f2b` (registro), `/api/auth/google`, `verifyEmail`, `forgot-password`, `reset-password`. JWT `HS256` válido **24 h** con `authVersion`. | **Refresh tokens móviles** rotativos (`POST /api/auth/refresh` + tabla `MobileRefreshToken`) para no pedir captcha SVG cada 24 h. **[PROPUESTA]** |
| **Human-Pass (`x-cs`) y ALTCHA** | **[EXISTENTE]** | `humanPass` TTL 1 h + `/api/human-pass/renew` (pide captcha SVG), `GET sync` (ALTCHA PBKDF2), `POST purchase-intent`. | Permitir renovación silenciosa de `x-cs` sin captcha SVG cuando la petición trae PoP `t=4` verificado. **[PROPUESTA]** |
| **Catálogo, Carrito, Checkout TM** | **[EXISTENTE]** | GraphQL completo (`shopPageBootstrap`, `products`, `product`, `x3c8d`, `cartReservationJob`), checkout TM vía `POST /api/client/pay`, status `/api/transfermovil/status`, `open-app`, `pay-session`. | Ninguna ruptura; la app puede operar al 100 % con esto. |
| **Notificaciones en vivo** | **[EXISTENTE SSE]** / **[PROPUESTA Push]** | `cupet-push-gateway` SSE (`/api/notifications/stream`, `/ack`) con ping 30 s y redelivery `?since=`. Stock es broadcast global. | Registro de `PushToken` + envío vía Expo Push / FCM / APNs para alertas con app cerrada y suscripción por producto. **[PROPUESTA]** |
| **Control de versión / Force-update** | **[PROPUESTA]** | `AppBuild.status` (`ACTIVE`/`DRAINING`/`REVOKED`) solo corta enrollment/PoP con 400/403 opaco si `APP_INSTALLATION_MODE≠off`. | Endpoint dedicado `GET /api/app/version` con `minVersionCode`, `latestVersionCode`, `forceUpdate`, `updateUrl` y mensaje. **[PROPUESTA]** |
| **Deep Links / Universal Links** | **[PROPUESTA]** | Deep links de salida hacia Transfermóvil (`intent://send/...` hacia `cu.etecsa.cubacel.tr.tm`) y `/api/verify-email` web. | Servir `/.well-known/assetlinks.json` y `/.well-known/apple-app-site-association` en el dominio para abrir la app oficial en enlaces de producto/pedido/verificación. **[PROPUESTA]** |
| **Nginx Rate-Limit para Bearer** | **[BRECHA INFRA]** | `nginx/nginx.conf` da bucket `graphql_auth` (25 r/s) solo si hay `$cookie_token`; sin cookie cae en `graphql` (8 r/s). | Reconocer también `Authorization: Bearer` en Nginx para tráfico autenticado de la app nativa. **[PROPUESTA]** |
| **CORS para Expo Web** | **[PARCIAL]** | Solo `cupet-push-gateway` envía `Access-Control-Allow-Origin: *`. Next.js no agrega cabeceras CORS. | Permitir orígenes locales/preview solo si se usará Expo Web en un dominio distinto; nativo Android/iOS no requiere CORS. **[PROPUESTA]** |
