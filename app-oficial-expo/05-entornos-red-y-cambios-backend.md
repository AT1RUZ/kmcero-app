# 6. Entornos y Red & 7. Cambios necesarios en este backend (Propuestas)

---

## 6. Entornos de red: desarrollo, staging y producción

### 6.1 Cómo conectar dispositivos y emuladores al servidor local

| Escenario | URL `EXPO_PUBLIC_API_BASE_URL` | Notas críticas de este repo |
| --- | --- | --- |
| **Android Emulator** | `http://10.0.2.2:3000` | `10.0.2.2` apunta al `localhost` del PC host. |
| **iOS Simulator** | `http://localhost:3000` | Comparte loopback del Mac. |
| **Dispositivo físico en misma Wi-Fi** | `http://<IP_LAN_TU_PC>:3000` | Abrir puerto `3000` en firewall. Recuerda que `wrapOpaqueW0` funciona en HTTP puro (no exige `SubtleCrypto`). |
| **Dispositivo físico remoto / OAuth / Webhooks** | `https://<subdominio>.trycloudflare.com` (Cloudflare Tunnel) o ngrok | Necesario para probar **TLS Pinning** (desactivado en túneles), **Universal Links** y **Google OAuth** desde móvil real. |
| **Producción** | `https://www.kmcero.cu` | Nginx (`nginx/nginx.conf`) atiende HTTPS y redirige HTTP a HTTPS (`301`). |

### 6.2 Cleartext HTTP en Android 9+ y PoP `APP_POP_ORIGIN`

1. **Cleartext en Android (`usesCleartextTraffic`):**  
   Android 9+ bloquea peticiones `http://` por defecto. El config plugin `withSecurityNetworkConfig.js` habilita `cleartextTrafficPermitted="true"` **únicamente** cuando `APP_ENV !== 'production'`. En `production` debe permanecer estrictamente en `false`.
2. **Coherencia con `APP_POP_ORIGIN` (`lib/attestation/pop-canonical.ts`):**  
   En PoP `t=4`, el backend compara la línea 3 del canonical `KM-CERO-POP/1` contra `process.env.APP_POP_ORIGIN` (o `NEXT_PUBLIC_APP_URL`, ej. `https://www.kmcero.cu`).  
   Si pruebas `t=4` a través de un túnel Cloudflare o Nginx local, `EXPO_PUBLIC_POP_ORIGIN` en el cliente debe coincidir exactamente con el origen configurado en el backend.

### 6.3 CORS: app nativa vs. Expo Web

- **Verificado en el código (`[EXISTENTE]`):**  
  - `next.config.mjs` y `app/api/graphql/route.ts` **NO** emiten cabeceras `Access-Control-Allow-Origin`.  
  - Únicamente `services/push-gateway/server.mjs` incluye `'Access-Control-Allow-Origin': '*'` para `/api/notifications/*`.
- **Impacto:**
  - En **Android / iOS nativo**, **CORS no aplica** (los clientes nativos no son navegadores). La app funciona perfectamente sin CORS en Next.js.
  - En **Expo Web** (`npx expo start --web`, corriendo en `http://localhost:8081` contra API en `http://localhost:3000` o `https://www.kmcero.cu`), el navegador **bloqueará las peticiones preflight `OPTIONS` y `POST`** si el backend no agrega CORS explícito para ese origen (ver propuesta 7.8).

---

## 7. Cambios necesarios / recomendados en ESTE backend (`[PROPUESTA / NO IMPLEMENTADO TODAVÍA]`)

Todo lo listado en esta sección **no existe todavía en el código actual** del repositorio, pero es necesario o altamente recomendable para llevar una app Expo a producción con experiencia móvil moderna.

---

### 7.1 Endpoint de versión mínima y Force Update (`GET /api/app/version`) **[PROPUESTA]**

**Situación actual (`[EXISTENTE]`):** `prisma/schema.prisma` tiene el modelo `AppBuild` (`packageId`, `certSha256`, `versionCode`, `channel`, `status: ACTIVE|DRAINING|REVOKED`), pero solo corta el enrollment/PoP con un `400/403` vacío si está `REVOKED` y `APP_INSTALLATION_MODE=enforce`. No existe un endpoint amigable que informe a la app qué actualización descargar antes de bloquearla.

**Cambio propuesto en `prisma/schema.prisma`:**
```prisma
// [PROPUESTA] Añadir configuración opcional en SystemConfig o tabla AppReleasePolicy
model AppReleasePolicy {
  id                 String   @id @default(cuid())
  platform           String   // "android" | "ios"
  packageId          String   @unique
  minVersionCode     Int      @default(1)
  latestVersionCode  Int      @default(1)
  latestVersionName  String   @default("1.0.0")
  forceUpdate        Boolean  @default(false)
  updateUrl          String
  message            String?
  updatedAt          DateTime @updatedAt
}
```

**Nuevo endpoint propuesto `app/api/app/version/route.ts`:**
```ts
// [PROPUESTA] app/api/app/version/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const packageId = req.nextUrl.searchParams.get('packageId')?.trim()
  const platform = req.nextUrl.searchParams.get('platform')?.trim() || 'android'
  const versionCode = Number(req.nextUrl.searchParams.get('versionCode') ?? 0)

  if (!packageId) {
    return NextResponse.json({ error: 'packageId requerido' }, { status: 400 })
  }

  const policy = await prisma.appReleasePolicy.findFirst({
    where: { packageId, platform },
  })

  if (!policy) {
    return NextResponse.json({
      minVersionCode: 1,
      latestVersionCode: versionCode || 1,
      forceUpdate: false,
      updateUrl: 'https://www.kmcero.cu/descargar-app',
    })
  }

  return NextResponse.json(
    {
      minVersionCode: policy.minVersionCode,
      latestVersionCode: policy.latestVersionCode,
      latestVersionName: policy.latestVersionName,
      forceUpdate: policy.forceUpdate && versionCode < policy.minVersionCode,
      updateUrl: policy.updateUrl,
      message: policy.message,
    },
    { headers: { 'Cache-Control': 'public, max-age=60' } },
  )
}
```

---

### 7.2 Refresh Tokens rotativos para móvil (`POST /api/auth/refresh`) **[PROPUESTA]**

**Situación actual (`[EXISTENTE]`):** `lib/auth-jwt.ts` genera un JWT único de **`24h`**. No hay refresh tokens; cada 24 h la app móvil pierde sesión y obliga al usuario a escribir contraseña y resolver captcha SVG (y si lo hace seguido activa `HUMAN_PASS_RELOGIN_DECAY`).

**Cambio propuesto en `prisma/schema.prisma`:**
```prisma
// [PROPUESTA]
model MobileRefreshToken {
  id             String    @id @default(cuid())
  userId         String
  installationId String?
  tokenHash      String    @unique
  familyId       String
  expiresAt      DateTime
  revokedAt      DateTime?
  replacedById   String?
  createdAt      DateTime  @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, revokedAt])
  @@index([familyId])
}
```

**Endpoint propuesto `app/api/auth/refresh/route.ts`:**
```ts
// [PROPUESTA] app/api/auth/refresh/route.ts
import { createHash, randomBytes } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { signAuthJwt } from '@/lib/auth-jwt'
import { issueHumanPass } from '@/lib/human-pass/server'
import { enforceAppPop } from '@/lib/attestation/enforce-pop'

function sha256Hex(raw: string) {
  return createHash('sha256').update(raw).digest('hex')
}

export async function POST(req: NextRequest) {
  const pop = await enforceAppPop(req, { route: 'auth:refresh' })
  if (!pop.ok) return pop.response

  const body = (await req.json().catch(() => ({}))) as { refreshToken?: string }
  const rawToken = body.refreshToken?.trim()
  if (!rawToken) {
    return NextResponse.json({ error: 'refreshToken requerido' }, { status: 400 })
  }

  const record = await prisma.mobileRefreshToken.findUnique({
    where: { tokenHash: sha256Hex(rawToken) },
    include: { user: true },
  })

  if (!record || record.expiresAt < new Date()) {
    return NextResponse.json({ error: 'Token expirado o inválido' }, { status: 401 })
  }

  // Detección de robo / reuso de token ya rotado: revocar toda la familia
  if (record.revokedAt) {
    await prisma.mobileRefreshToken.updateMany({
      where: { familyId: record.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    return NextResponse.json({ error: 'Refresh token comprometido' }, { status: 401 })
  }

  if (!record.user.isActive) {
    return NextResponse.json({ error: 'Cuenta suspendida' }, { status: 403 })
  }

  // Rotar token en transacción
  const nextRaw = randomBytes(48).toString('base64url')
  const nextRow = await prisma.$transaction(async (tx) => {
    const created = await tx.mobileRefreshToken.create({
      data: {
        userId: record.userId,
        installationId: pop.installationId ?? record.installationId,
        tokenHash: sha256Hex(nextRaw),
        familyId: record.familyId,
        expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000), // 30 días
      },
    })
    await tx.mobileRefreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date(), replacedById: created.id },
    })
    return created
  })

  const jwtToken = signAuthJwt({
    userId: record.user.id,
    email: record.user.email,
    role: record.user.role,
    authVersion: record.user.authVersion,
  })
  const humanPass = issueHumanPass({ userId: record.user.id })

  return NextResponse.json({
    token: jwtToken,
    refreshToken: nextRaw,
    tokenId: nextRow.id,
    humanPass,
  })
}
```
*(Además, al emitir sesión en `x9f2a`, `x9f2b` y `/api/auth/google`, si el cliente pertenece a `officialApp` se adjuntaría `refreshToken` en el objeto devuelto).*

---

### 7.3 Renovación silenciosa de `humanPass` (`x-cs`) para instalaciones PoP `t=4` **[PROPUESTA]**

**Situación actual (`[EXISTENTE]`):** `POST /api/human-pass/renew` exige resolver un nuevo captcha SVG cada hora.

**Propuesta:** En `app/api/human-pass/renew/route.ts`, si la petición trae un `dp` `t=4` con PoP válido verificado en modo `enforce` y la instalación tiene historial limpio (`riskScore === 0`), permitir emitir un nuevo `humanPass` (`{ silent: true }`) sin pedir SVG captcha, reduciendo fricción en compras móviles legítimas mientras los bots/clones siguen atrapados.

---

### 7.4 Corrección en `nginx/nginx.conf` para `Authorization: Bearer` **[PROPUESTA]**

**Brecha real verificada (`[EXISTENTE]` en `nginx/nginx.conf` línea 288):**
Actualmente Nginx decide el tier `graphql_auth` (`25 req/s`) así:
```nginx
if ($cookie_token ~ ".") {
    set $gql_tier "auth";
}
```
Como la app Expo envía `Authorization: Bearer <JWT>` (y **no** `Cookie: token=...`), cae en el tier anónimo `graphql` (`8 req/s`, burst `15`), sufriendo `429` prematuros al abrir catálogo + bootstrap + carrito + notificaciones.

**Solución propuesta en `nginx/nginx.conf` (bloque `http` + `location = /api/graphql`):**
```nginx
# [PROPUESTA] En el bloque http { ... } de nginx/nginx.conf:
map "$cookie_token|$http_authorization" $gql_is_auth {
    default                         0;
    "~*^[^|]+."                     1;  # Tiene cookie token
    "~*\|Bearer\s+[A-Za-z0-9\-_.]+" 1;  # Tiene header Authorization: Bearer
}

map $gql_is_auth $gql_limit_anon_key {
    0 $binary_remote_addr;
    1 "";
}

map $gql_is_auth $gql_limit_auth_key {
    0 "";
    1 $binary_remote_addr;
}
```
Y en `location = /api/graphql` usar ambas zonas con los `$gql_limit_*_key` en lugar de `if ($cookie_token ~ ".")`.

---

### 7.5 Registro de Push Tokens y envío vía Expo Push / FCM (`services/push-gateway`) **[PROPUESTA]**

**Situación actual (`[EXISTENTE]`):** Solo existe SSE. En iOS y Android con la app cerrada (killed), SSE no despierta al dispositivo.

**Propuesta:**
1. Modelo Prisma `DevicePushToken`: `(id, userId, installationId, provider: "EXPO"|"FCM"|"APNS", pushToken, platform, active, updatedAt)`.
2. Endpoint `POST /api/notifications/push-token` (Bearer + PoP) para registrar/actualizar el token devuelto por `Notifications.getExpoPushTokenAsync()`.
3. Endpoint `DELETE /api/notifications/push-token` al ejecutar `logout`.
4. En `lib/notifications/push-events.ts` (donde hoy se publica a Redis `notif:user:<userId>` para el gateway SSE), despachar un job asíncrono hacia `https://exp.host/--/api/v2/push/send` (Expo Push API) o Firebase Admin SDK para notificaciones personales (`ORDER_UPDATED`, `PAYMENT_RECEIVED`, `NEW_MESSAGE`) y suscripciones de stock por producto (`ProductStockWatch` — también propuesta pendiente en `docs/informes/2026-10/06/notificaciones-app-oficial.md`).

---

### 7.6 Soporte iOS (`bundleId` / App Attest) y Play Integrity real **[PROPUESTA]**

**Situación actual (`[EXISTENTE]`):**
- `AppBuild` en `prisma/schema.prisma` exige `certSha256` de 64 hex (concepto de firma APK Android).
- `lib/attestation/play-integrity.ts` es un stub (`play_integrity_not_implemented`).

**Propuesta:**
- Agregar `platform String @default("android")` en `AppBuild` y aceptar `bundleId` + `teamId` en iOS.
- En Android distribuciones Play Store: implementar en `lib/attestation/play-integrity.ts` la llamada a `playintegrity.googleapis.com/v1/{packageName}:decodeIntegrityToken` verificando `appRecognitionVerdict == "PLAY_RECOGNIZED"` y `appLicensingVerdict`, manteniendo `APP_KEY_ATTESTATION_POLICY=optional` para que los usuarios cubanos vía **Apklis/APK directa** no queden bloqueados.
- En iOS: implementar verificación CBOR de Apple App Attest (`attestationObject` + `assertion`).

---

### 7.7 Archivos `.well-known` para Universal Links / App Links **[PROPUESTA]**

Hoy no existen `public/.well-known/assetlinks.json` ni `public/.well-known/apple-app-site-association`. Para habilitar apertura directa en la app móvil al pulsar enlaces `https://www.kmcero.cu/product/...` o `/verificar-email?token=...`:

```json
// [PROPUESTA] public/.well-known/assetlinks.json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "cu.cupet.isp.kmcerocliente",
      "sha256_cert_fingerprints": [
        "<SHA256_CON_DOS_PUNTOS_DEL_CERTIFICADO_PRODUCCION>"
      ]
    }
  }
]
```

```json
// [PROPUESTA] app/.well-known/apple-app-site-association/route.ts (Content-Type: application/json)
{
  "applinks": {
    "details": [
      {
        "appIDs": ["<APPLE_TEAM_ID>.cu.cupet.isp.kmcerocliente"],
        "components": [
          { "/": "/product/*" },
          { "/": "/verificar-email" },
          { "/": "/orders/*" }
        ]
      }
    ]
  }
}
```

---

### 7.8 CORS configurable para Expo Web & Hardening Admin API **[PROPUESTA]**

1. **CORS para Expo Web:** Si se desea compilar `expo start --web` contra el backend, añadir soporte configurable mediante `ALLOWED_CORS_ORIGINS` en `next.config.mjs` o `middleware.ts` incluyendo en `Access-Control-Allow-Headers`: `Authorization, Content-Type, x-dp, x-cs, x-dp-ts, x-dp-nonce, x-dp-content-sha256, x-dp-proof, sec-ch-ua, sec-ch-ua-mobile, sec-ch-ua-platform`.
2. **Hardening de `lib/auth/require-admin-api.ts` (hallazgo P0 ya detectado en `mapa-choque-apks-abusivas-vs-tienda.md`):** Revalidar en Prisma `role`, `isActive` y `authVersion` dentro de `verifyBearer()` para que un JWT antiguo revocado no mantenga acceso a endpoints `/api/admin/*`.
