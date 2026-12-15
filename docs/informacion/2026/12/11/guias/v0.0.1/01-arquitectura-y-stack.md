# Arquitectura y stack

[Índice](README.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md) · [API](02-api-rest.md) · [GraphQL](03-graphql.md) · [Seguridad](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md)

---

## Visión general

```mermaid
flowchart LR
  subgraph App["kmcero-app Expo 58"]
    UI["Pantallas App.tsx switch"]
    TQ["TanStack Query"]
    API["src/api + src/security"]
  end
  subgraph BE["Backend KM CERO"]
    NEXT["Next.js 16 App Router"]
    GQL["Apollo GraphQL /api/graphql"]
    REST["REST /api/*"]
    PGW["cupet-push-gateway SSE"]
  end
  subgraph Data["Datos"]
    PG[(PostgreSQL Prisma)]
    Redis[(Redis)]
    MinIO[(MinIO S3)]
  end
  UI --> TQ --> API
  API -->|HTTPS + UA + x-dp + x-cs + PoP| NEXT
  NEXT --> GQL
  NEXT --> REST
  NEXT --> PG
  NEXT --> Redis
  REST --> MinIO
  API -->|SSE Bearer| PGW
```

---

## Stack web (fuente de verdad)

Extraído de `tienda-virutal/package.json` y docs `docs/app-oficial-expo/` (nov 2026):

| Capa | Tecnología | Notas |
| --- | --- | --- |
| Framework | **Next.js ^16.1.4** App Router | `app/api/**`, `app/dashboard/buyer/**` |
| UI web | React ^19.2 | Buyer dashboard |
| GraphQL | Apollo Server 5 + Apollo Client 4 | `app/api/graphql/route.ts`, `lib/graphql/**` |
| ORM | Prisma ^7.8 + PostgreSQL | `prisma/schema.prisma` |
| Cache / rate limit | Redis | Rate limits GraphQL + pub/sub notifs |
| Media | MinIO (S3) | Upload + proxy `/api/media` |
| Push en vivo | `cupet-push-gateway` | SSE `/api/notifications/stream` |
| Pagos buyer | Transfermóvil (+ Laberinto opcional) | REST checkout / client pay |

Nombre npm del proyecto web: `market-places-cupet`.

---

## Stack app (`kmcero-app`)

De `package.json` / `app.json` (rama `dev-zurita`):

| Capa | Tecnología | Versión / ruta |
| --- | --- | --- |
| Runtime | **Expo ~58.0.25** + RN 0.88 + React 19.3 | Dev Client (`expo-dev-client`) |
| Package id | `cu.cupet.isp.kmcerocliente` | Android + iOS |
| Datos servidor | `src/api/**` (fetch + GraphQL strings) | Sin Apollo Client en app |
| Cache UI | **@tanstack/react-query ^5.108** | |
| Auth storage | `expo-secure-store` | JWT, x-cs, x-dp |
| Crypto / PoP | `src/security/**` + módulo nativo `kmcero-keystore` | w0, ALTCHA, PoP EC P-256 |
| Notificaciones | `expo-notifications` + SSE propio | |
| OTA | `expo-updates` | EAS project en `app.json` |
| OAuth Google | `expo-auth-session` | Flag off por defecto |
| Telemetría | `@sentry/react-native` | Opcional vía DSN |

### Estructura relevante de la app

```
src/
  api/          # HTTP, GraphQL, endpoints, shop, orders, auth, attest…
  auth/         # guards, googleOAuth
  security/     # PoP, w0, secureStorage, TLS pin, ALTCHA
  screens/      # Login, Register, Shop, Orders, Account, …
  components/   # shop/, auth/, …
  navigation/   # types.ts (ScreenName)
  theme/        # colors, typography (Exo+Molgan hoy), spacing
  i18n/         # es.ts, en.ts
  lib/          # cartExpiry, notifications/sseClient, …
App.tsx         # switch de pantallas
app.json        # iconos, scheme kmcero, updates, plugins seguridad
```

---

## Mapa rutas buyer web ↔ pantallas app

### Web (`app/dashboard/buyer/…`)

| Ruta web | Propósito |
| --- | --- |
| `/dashboard/buyer/shop` | Catálogo + filtros + destacados |
| `/dashboard/buyer/shop/checkout` | Checkout (dirección, método pago) |
| `/dashboard/buyer/orders` | Listado pedidos |
| `/dashboard/buyer/orders/[id]` | Detalle pedido |
| `/dashboard/buyer/addresses` | CRUD direcciones |
| `/dashboard/buyer/profile` | Perfil |
| `/dashboard/buyer/cambiar-contrasena` | Cambio de contraseña |
| Top bar (`components/top-bar.tsx`) | Avatar, menú cuenta, carrito drawer |
| `components/dashboard/buyer/Cart-Drawer.tsx` | Carrito + countdown `expiresAt` |
| `components/site-announcement-gate.tsx` | Avisos del sitio |

Auth web: páginas/login GraphQL opaco + cookie `POST /api/auth/session`.

### App (`src/navigation/types.ts` + screens)

| ScreenName | Archivo | Equivalente web |
| --- | --- | --- |
| `login` | `LoginScreen.tsx` | Login |
| `registro` | `RegisterScreen.tsx` | Registro |
| `recuperar` / `recuperarNueva` | Recover / NewPassword | Forgot / reset |
| `verificarEmail` | `VerifyEmailScreen.tsx` | Verify email |
| `shop` | `ShopScreen.tsx` | `/shop` (+ product deep link) |
| `pedidos` | `OrdersScreen.tsx` | `/orders` (listado; **falta** detalle pantalla) |
| `cuenta` | `AccountScreen.tsx` | Menú cuenta (mínimo hoy) |
| `cuentaSuspendida` | `BannedScreen.tsx` | Ban |
| `accesoRestringido` | `AccessBlockedScreen.tsx` | Access block |
| `forceUpdate` | `ForceUpdateScreen.tsx` | Force update (propuesta API) |
| `unauthorized` | `UnauthorizedScreen.tsx` | — |

**Paridad:** la app debe replicar mecanismos buyer activos de la web (gates en layouts, auth modal captcha, cuenta, pedidos, carrito, notifs). Ver [plan](../../../../../../feature/2026/12/11/guias/v0.0.1/00-plan-implementacion.md).

**Tras Punto 2 (plan):** tabs autenticados **Tienda | Pedidos | Más**, FAB carrito; (P8) `OrderDetailScreen` desde Pedidos; (P5) gates announcements/CI/email post-auth; (P1.5) captcha en modal.

Deep links (`app.json`): `kmcero://` y `https://www.kmcero.cu` / `kmcero.cu` con `/verificar-email`, `/product`, `/reset-password`.

---

## Capas de comunicación app → backend

1. **Bootstrap:** `GET /api/client/meta` (cifrado) → `ops[]`, `paths[]`, `po[]`, `keys[]`.
2. **Attest:** `GET/POST /api/client/attest` → `x-dp` (device pass).
3. **Auth:** mutaciones opacas GraphQL o Google REST → JWT + `humanPass` (`x-cs`) en SecureStore; opcional cookie vía session (web).
4. **Catálogo / carrito / pedidos:** `POST /api/graphql` (o path rotado) con Bearer + headers de navegador + PoP si `t=4`.
5. **Pago TM:** `sync` → ALTCHA → `purchase-intent` / `pay` cifrados, o flujos transfermovil REST.
6. **Notifs:** SSE gateway + GraphQL bandeja.

Detalle: [02-api-rest.md](02-api-rest.md), [03-graphql.md](03-graphql.md), [05-seguridad.md](../../../../../../seguridad/2026/12/11/guias/v0.0.1/05-seguridad.md).
