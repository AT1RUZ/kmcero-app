# Arquitectura y stack

[Índice](README.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md) · [API](02-api-rest.md) · [GraphQL](03-graphql.md) · [Seguridad](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md) · [Push](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md)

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

Extraído de `tienda-virutal/package.json` y docs `docs/app-oficial-expo/`:

| Capa | Tecnología | Notas |
| --- | --- | --- |
| Framework | **Next.js ^16.1.4** App Router | `app/api/**`, `app/dashboard/buyer/**` |
| UI web | React ^19.2 | Buyer dashboard |
| GraphQL | Apollo Server 5 + Apollo Client 4 | `app/api/graphql/route.ts`, `lib/graphql/**` |
| ORM | Prisma ^7.8 + PostgreSQL | `prisma/schema.prisma` |
| Cache / rate limit | Redis | Rate limits GraphQL + pub/sub notifs |
| Media | MinIO (S3) | Upload + proxy `/api/media` |
| Push en vivo | `cupet-push-gateway` | SSE — ver [10](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md) |
| Pagos buyer | Transfermóvil (+ Laberinto opcional) | REST checkout / client pay |
| Tema | `next-themes` + tokens oklch | `app/globals.css` |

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
| Notificaciones | `expo-notifications` + SSE propio | `src/lib/notifications/sseClient.ts` |
| OTA | `expo-updates` | `src/lib/updates/otaUpdates.ts` |
| OAuth Google | `expo-auth-session` | Flag off por defecto |
| Telemetría | `@sentry/react-native` | Opcional vía DSN |

### Estructura relevante

```
src/
  api/          # HTTP, GraphQL, endpoints, shop, orders, auth, attest…
  auth/         # guards, AuthContext, googleOAuth
  security/     # PoP, w0, secureStorage, TLS pin, ALTCHA
  screens/      # Login, Register, Shop, Orders, Account, ForceUpdate…
  components/   # shop/, auth/, BuyerTabShell, gates…
  navigation/   # types.ts (ScreenName)
  theme/        # colors, typography (Geist+Molgan), spacing
  i18n/         # es.ts, en.ts
  lib/          # cartExpiry, notifications/, updates/
App.tsx         # switch de pantallas + shell autenticado
app.json        # iconos, scheme kmcero, updates, plugins seguridad
```

---

## Mapa rutas buyer web ↔ pantallas app

### Web (`app/dashboard/buyer/…`)

| Ruta web | Propósito | Corrección v0.1.0 |
| --- | --- | --- |
| `/dashboard/buyer/shop` | Catálogo + filtros + destacados | P5 C7/C8/C15 |
| Modal producto | `Producto-Modal.tsx` | P6 C12 |
| `/dashboard/buyer/shop/checkout` | Checkout | Mantener |
| `/dashboard/buyer/orders` | Listado | P7 C13 |
| `/dashboard/buyer/orders/[id]` | Detalle / print | P7 C13 |
| `/dashboard/buyer/addresses` | CRUD direcciones | P8 C1/C14/C20 |
| `/dashboard/buyer/profile` | Perfil | Hub Más P2 |
| `/dashboard/buyer/cambiar-contrasena` | Password | Mantener |
| Top bar | Avatar, campana, menú | P3 C2 campana |
| `Cart-Drawer.tsx` | Carrito + timer sobre total | P1 C19 |
| `site-announcement-gate.tsx` | Avisos | Ya en baseline |

Auth web: login/registro con captcha en **Dialog** + cookie `POST /api/auth/session`.

### App (`src/navigation/types.ts` + screens)

| ScreenName | Archivo | Equivalente web |
| --- | --- | --- |
| `login` | `LoginScreen.tsx` | Login (+ C5 error path) |
| `registro` | `RegisterScreen.tsx` | Registro |
| `recuperar` / `recuperarNueva` | Recover / NewPassword | Forgot / reset |
| `verificarEmail` | `VerifyEmailScreen.tsx` | Verify email |
| `shop` | `ShopScreen.tsx` | `/shop` |
| `pedidos` | `OrdersScreen.tsx` | `/orders` |
| (detalle) | `OrderDetailScreen.tsx` | `/orders/[id]` |
| `cuenta` | `AccountScreen.tsx` + hijas | Menú Más (C4 hub) |
| `cuentaSuspendida` | `BannedScreen.tsx` | Ban + contactos |
| `accesoRestringido` | `AccessBlockedScreen.tsx` | Access block |
| `forceUpdate` | `ForceUpdateScreen.tsx` | Force update (C9) |
| `unauthorized` | `UnauthorizedScreen.tsx` | — |

Shell autenticado: tabs **Tienda | Pedidos | Más** + FAB carrito (`BuyerTabShell`).

Deep links (`app.json`): `kmcero://` y `https://www.kmcero.cu` / `kmcero.cu` con `/verificar-email`, `/product`, `/reset-password`.

---

## Capas de comunicación app → backend

1. **Bootstrap:** `GET /api/client/meta` (cifrado) → `ops[]`, `paths[]`, `po[]`, `keys[]`.
2. **Attest:** `GET/POST /api/client/attest` → `x-dp` (device pass).
3. **Auth:** mutaciones opacas GraphQL o Google REST → JWT + `humanPass` (`x-cs`) en SecureStore.
4. **Catálogo / carrito / pedidos:** `POST /api/graphql` (o path rotado) con Bearer + headers + PoP si `t=4`.
5. **Pago TM:** `sync` → ALTCHA → `purchase-intent` / `pay` cifrados, o flujos transfermovil REST.
6. **Notifs:** SSE gateway ([10](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md)) + GraphQL bandeja.

Detalle: [02-api-rest.md](02-api-rest.md), [03-graphql.md](03-graphql.md), [05-seguridad.md](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md).
