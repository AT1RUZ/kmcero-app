# GraphQL buyer — operaciones y selection sets

[Índice](README.md) · [API REST](02-api-rest.md) · [Prisma](04-schema-prisma.md) · [Flujos](../../../../../../feature/2026/12/11/guias/v0.1.0/06-flujos-buyer.md) · [Push](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md)

---

## Endpoint

- Canónico: **`POST /api/graphql`**
- Con rotación: `/api/client/{paths[po[9]]}` vía `resolveGraphqlPath(meta)` (`src/api/endpoints.ts`)
- Servidor: `tienda-virutal/app/api/graphql/route.ts`
- Schema: `lib/graphql/schema/typeDefs.ts` + resolvers en `lib/graphql/schema/resolvers/**`
- Cliente web: Apollo (`lib/graphql/queries/**`, `mutations/**`)
- Cliente app: strings + `graphqlRequest` / `opaqueMutation` (`src/api/graphqlClient.ts`) — **sin** Apollo

Catálogo de nombres en app: `src/api/graphql.ts` (`GRAPHQL_OPERATIONS` + opacas).

---

## Mutaciones opacas {#opacas}

Nombres canónicos (referencia). En runtime el nombre real sale de `meta.ops[i]`:

| Kind | Índice `ops[]` | Campo canónico | OperationName web | Clave cifrado `k` |
| --- | --- | --- | --- | --- |
| login | 0 | `x9f2a` | `X9f2a` | `svgCaptchaId` |
| register | 1 | `x9f2b` | `X9f2b` | `svgCaptchaId` |
| addToCart | 2 | `x3c8d` | `X3c8d` | `x-cs` (humanPass) |
| createOrder | 3 | `x3c8e` | `X3c8e` | `x-cs` |

Fuente web: `lib/graphql/opaque-mutation-ids.ts`.

Documento web login (ejemplo real):

```graphql
mutation X9f2a($e: OpaqueEnvelope!) {
  x9f2a(e: $e) {
    p
  }
}
```

(`lib/graphql/mutations/auth.ts`)

El cliente envía variables `{ e: { p, k } }` donde `p` es payload cifrado `w0.` (email/password/captcha answer, etc.). Respuesta `{ p }` cifrada → tras unwrap: `{ token, humanPass, user }` (campos usados por `src/api/auth.ts`).

**App:** `opaqueMutation` + `resolveOpaqueOperation(meta, kind)`. **Nunca** hardcodear solo `x9f2a` si la rotación está on.

addToCart / createOrder también exigen PoW ALTCHA (`cx`) + human-pass (ver [seguridad](../../../../../../seguridad/2026/12/11/guias/v0.1.0/05-seguridad.md)).

---

## Catálogo {#catalogo}

Auth: bearer; con `PUBLIC_SHOP_ENABLED=true` pueden ser anónimos. App default: **exige login** (`requireLoginForShop()`).

### `shopPageBootstrap`

Variables (app + web): `category`, `categories`, `search`, `sellerId`, `brands`, `ratings`, `featuredLimit`.

Selection set **app** (`src/api/shop.ts`):

```graphql
query ShopPageBootstrap(...) {
  shopPageBootstrap(...) {
    categories { id name slug productCount }
    featuredProducts {
      id code title price images
      stockAvailabilityTier isInStock
      highDemandReservationQueue
      dailyMinQuantityPerUser dailyMaxQuantityPerUser
      deliveryOptions description
    }
    productPriceBounds { min max }
  }
}
```

Web (`lib/graphql/queries/shop-bootstrap.ts`) pide más en categorías (`parent`, `productCountSeller`) y fragmento carrusel `FEATURED_CAROUSEL_FRAGMENT`.

### `products`

Variables: `categories`, `minPrice`, `maxPrice`, `search`, `sortBy`, `sellerId`, `limit` (máx **48**), `offset` (máx **10000**), `brands`, `ratings`.

App pide:

```graphql
products(...) {
  products { /* mismos campos CATALOG_PRODUCT_FIELDS */ }
  total
  page
  totalPages
  hasNextPage
}
```

**v0.1.0 P5 (C15):** primera página `limit` **7–10** + `hasNextPage` / `onEndReached` + skeleton. Sort `sortBy`: `featured` \| `price-low` \| `price-high` \| `newest` (C8).

**Filtro `brands`:** en el backend filtra por **nombre del vendedor** (`seller.name`), no por un campo `brand` en Product.

### `product(id)`

Mismos campos de producto de catálogo.

### Otras catálogo

| Op | Auth | Notas |
| --- | --- | --- |
| `productPickupBranches` | bearerOptional | Sucursales pickup |
| `userProductDailyUsage` | bearer | Límites diarios |
| `categories` | public | |
| `unitOfMeasures` | public | |

Resolver bootstrap/products: `lib/graphql/schema/resolvers/product.ts` (+ `assert-catalog-viewer`).

---

## Usuario / perfil {#usuario}

| Op | Tipo | App hoy |
| --- | --- | --- |
| `me` | query | Catalogada; verificar uso en pantallas |
| `updateProfile(name, avatar)` | mutation | **Sí** — `src/api/profile.ts` |
| `changePassword(currentPassword, newPassword)` | mutation | UI en cuenta (baseline) |
| `setBuyerIdentityCard(identityCard)` | mutation | Gate CI (baseline) |
| `verifyEmail(token)` | mutation | Auth flow |
| `resendVerificationEmail` | mutation | Auth |
| `verificationEmailStatus` | query | Auth |
| `logout` | mutation | Opcional; app usa sobre todo `DELETE /api/auth/session` |

Ejemplo web changePassword:

```graphql
mutation ChangePassword($currentPassword: String!, $newPassword: String!) {
  changePassword(currentPassword: $currentPassword, newPassword: $newPassword)
}
```

UpdateProfile app:

```graphql
mutation UpdateProfile($name: String, $avatar: String) {
  updateProfile(name: $name, avatar: $avatar) {
    id email name role emailVerified avatar
  }
}
```

---

## Carrito {#carrito}

### Schema GraphQL (web `typeDefs.ts`)

```graphql
type Cart {
  id: ID!
  items: [CartItem!]!
  totalItems: Float!
  subtotal: Float!
  shippingCost: Float!
  tax: Float!
  total: Float!
  # ... createdAt, updatedAt, user
}

type CartItem {
  id: ID!
  product: Product!
  quantity: Float!
  price: Float!
  addedAt: DateTime!
  expiresAt: DateTime   # ← de ProductReservation vía resolver
}
```

**Importante:** `expiresAt` está en **CartItem**, no en `Cart`. Resolver (`resolvers/cart.ts`): lee `productReservation` por `cartItemId`; si poison APK activo, devuelve fecha en el pasado.

### Web — selection set real (`shop-cart.ts`)

```graphql
query GetShopCart {
  myCartShop {
    id
    totalItems
    items {
      id
      quantity
      price
      expiresAt
      product {
        id title images
        allowFractionalQuantity quantityStep
        highDemandReservationQueue
        dailyMinQuantityPerUser dailyMaxQuantityPerUser
        stockAvailabilityTier
        unitOfMeasure { id code name symbol }
      }
    }
  }
}
```

### App (`CART_SHOP_FIELDS` en `shop.ts`) — `expiresAt` en ítems (obligatorio)

```graphql
query MyCartShop {
  myCartShop {
    id
    items {
      id
      quantity
      price
      expiresAt
      product {
        id title price images
        stockAvailabilityTier isInStock deliveryOptions
        highDemandReservationQueue
        dailyMinQuantityPerUser dailyMaxQuantityPerUser
      }
    }
  }
}
```

Comentario en código app: no pedir `itemCount` ni `expiresAt` en **Cart raíz** (no existen / rompen). Sí pedir `expiresAt`/`price` en **CartItem**. Countdown = mínimo de `items.expiresAt`.

**C19:** UI del timer **debajo de la lista, encima del total** (paridad `Cart-Drawer.tsx` web).

### Mutaciones carrito

| Op | Notas |
| --- | --- |
| `x3c8d` (addToCart opaco) | Tras purchase-intent + PoW |
| `updateCartItem` | Puede devolver `job` (`cartReservationJob`) |
| `removeFromCart` | |
| `clearCart` | |
| `myCart` / `myCartItemCount` | Alternativas; app usa `myCartShop` |
| `cartReservationJob(id)` | Poll cola alta demanda — app pide `id status errorMessage` (no `position`: rechazado en prod) |

---

## Direcciones {#direcciones}

App selection set (campos Prisma/GraphQL **reales** de prod):

```graphql
id name recipient phone street city state zipCode country
identityDocumentType identityCard isDefault
```

Etiqueta opcional: **`name`** (Prisma `Address.name`) — **no** `label`. La UI muestra “etiqueta” y `BuyerAddress` mapea UX↔prod en `normalizeBuyerAddress` / `toAddressInput`:

| UX (`BuyerAddress`) | GraphQL / `AddressInput` |
| --- | --- |
| `label` | `name` |
| `fullName` | `recipient` |
| `line1` | `street` |
| `municipality` | `city` |
| `province` | `state` |
| `identityDocumentNumber` | `identityCard` |

Ops: `myAddresses`, `createAddress`, `updateAddress`, `deleteAddress`, `setDefaultAddress`.

Web buyer page: `app/dashboard/buyer/addresses/page.tsx`.

Mutaciones prod: `createAddress(input: AddressInput!)`, `updateAddress(id: ID!, input: AddressInput!)` — **no** existen `CreateAddressInput` / `UpdateAddressInput`. Input: `name?`, `recipient`, `phone`, `street`, `city`, `state`, `zipCode`, `country`, `identityDocumentType`, `identityCard`, `isDefault?`.

---

## Pedidos {#pedidos}

### Listado app (`src/api/orders.ts`)

```graphql
query MyOrders($limit: Int, $offset: Int) {
  myOrders(limit: $limit, offset: $offset) {
    id orderNumber status paymentStatus paymentMethod
    total createdAt expiresAt
    items {
      id quantity priceAtPurchase selectedDeliveryMethod pickupPin
      product { id title images }
    }
    subOrders { /* mismo shape, nivel degradable */ }
  }
}
```

Degradación automática si `GRAPHQL_VALIDATION_FAILED` (3 niveles de selection).

### Detalle web (referencia C13 / P7)

`GET_MY_ORDERS` / `GET_ORDER_DETAILS` en `lib/graphql/queries/order.ts` incluyen shipping completo, seller, PIN expiry, `tmAwaitingStockReservation`, etc. Elevación 1:1 UI = **P7**.

### Mutaciones pedidos

| Op | Uso plan |
| --- | --- |
| `cancelOrder` | P7 C13 |
| `requestOrderRefund` | P7 C13 |
| `orderRefundEligibility` | P7 C13 |
| `pollTransfermovilOrderStatus` | pago |
| `recoverTransfermovilCancelledPaidOrder` | edge TM |
| `fulfillTransfermovilAwaitingStockReservation` | edge TM |
| `order` / `orderByNumber` | detalle |

Create order: opaco `x3c8e`.

---

## Notificaciones {#notificaciones}

| Op | Tipo |
| --- | --- |
| `myNotifications` | query |
| `unreadNotificationsCount` | query |
| `markNotificationAsRead` | mutation |
| `markAllNotificationsAsRead` | mutation |
| `deleteNotification` | mutation |

Web: `lib/graphql/queries/notification.ts`, `mutations/notification.ts`. App: catalogadas; badge unread = **C2**; inbox = **P3.3**.

SSE en vivo: [10-push-gateway.md](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md) · [02#sse](02-api-rest.md#sse).

**Nota C20 / direcciones:** no exigir `zipCode` en UI; cliente envía `DEFAULT_ADDRESS_ZIP_CODE` (`toAddressInput` también normaliza `""` → default).

---

## Fuera de alcance buyer (no implementar)

| Grupo | Ops catalogadas en app | Motivo |
| --- | --- | --- |
| Wishlist | `myWishlist`, add/remove/clear | Resolvers no activos / plan lo excluye |
| Reviews | productReviews, createReview… | No en plan 1–10 |
| Mensajería | conversations, sendMessage… | No buyer core plan |
| Dispatcher | pickupOrders, markOrderFulfilled | APK despachador |

---

## Paths de referencia en la web (lectura)

| Qué | Path |
| --- | --- |
| typeDefs | `lib/graphql/schema/typeDefs.ts` |
| Resolvers index | `lib/graphql/schema/resolvers/index.ts` |
| Cart | `resolvers/cart.ts` |
| Product / bootstrap | `resolvers/product.ts` |
| Order | `resolvers/order.ts` |
| Auth opaco | `resolvers/auth.ts` |
| Opaque IDs | `lib/graphql/opaque-mutation-ids.ts` |
| Queries buyer | `lib/graphql/queries/shop-*.ts`, `order.ts`, `address.ts`, `cart.ts` |
| Middleware auth GQL | `lib/graphql/middleware/auth.ts` |
| Rate limits | `lib/graphql/enforce-graphql-rate-limits.ts` |
