# Schema Prisma — extracto buyer-critical

[Índice](README.md) · [GraphQL](03-graphql.md) · [Flujos](../../../../../../feature/2026/12/11/guias/v0.1.0/06-flujos-buyer.md) · [Plan](../../../../../../feature/2026/12/11/guias/v0.1.0/00-plan-implementacion.md)

**Fuente:** `tienda-virutal/prisma/schema.prisma` (rama `dev-zurita`). El archivo completo supera ~1700 líneas; aquí solo lo necesario para la app compradora + punteros.

---

## SystemConfig

Controla TTL de reserva de carrito y registro:

| Campo | Tipo | Default | Uso |
| --- | --- | --- | --- |
| `key` | String @unique | `"default"` | Singleton lógico |
| `cartExpirationMinutes` | Int | **10** | TTL reserva → `CartItem.expiresAt` GraphQL |
| `reservationAutoCleanupMinutes` | Int | 5 | Limpieza |
| `refreshTimerOnAddToCart` | Boolean | true | Reinicia timer al añadir |
| `refreshTimerOnQtyUpdate` | Boolean | true | Reinicia al cambiar qty |
| `registrationEnabled` | Boolean | true | Cierra altas públicas si false |
| `buyerIdentityRemoteVerifyEnabled` | Boolean | true | Verificación remota CI |

App no lee este modelo directo; el efecto llega por `expiresAt` en ítems y por `registration-status` REST.

---

## User (campos buyer)

| Campo | Notas |
| --- | --- |
| `id`, `email` @unique, `password`, `name?`, `avatar?` | Perfil |
| `role` | Default `BUYER` |
| `emailVerified` | Gate compras / banners (baseline) |
| `identityCard?` | CI cubano 11 dígitos; `@@unique` no-null; gate buyer (baseline) |
| `authVersion` | Invalidación JWT al cambiar password |
| `isActive` | |
| Relaciones buyer | `addresses`, `cart`, `orders` (BuyerOrders), `notifications`, `reservations`, `siteAnnouncementAcks`, … |

Omitidos aquí: campos seller (businessName, Transfermóvil source, Telegram, lottery, etc.) salvo que afecten lectura de pedido (`seller` en Order).

---

## Product (vitrina)

| Campo | Notas app |
| --- | --- |
| `id`, `title`, `description`, `price`, `images[]` | Catálogo |
| `code` | Non-null en Prisma; **en prod algunos null** → GraphQL puede fallar si se pide en carrito (app **no** pide `code` en línea de carrito) |
| `categoryId`, `sellerId`, `isActive` | Filtros |
| `deliveryOptions` | `DeliveryOption[]` |
| `averageRating`, `reviewCount` | Filtro ratings (P5 C8) |
| `dailyMinQuantityPerUser`, `dailyMaxQuantityPerUser` | Decimal?; límites diarios |
| `highDemandReservationQueue` | Alta demanda / sorteo |
| `allowsRefund` | Devolución TM |
| `allowFractionalQuantity`, `quantityStep` | UI qty |
| Relación `stock` | `ProductStock` |
| Relación `reservations` | `ProductReservation` |

GraphQL expone además `stockAvailabilityTier`, `isInStock` (calculados / poison-aware) — no son columnas Prisma directas con esos nombres en Product.

---

## Cart / CartItem / ProductReservation

```
User 1──1 Cart 1──* CartItem *──1 Product
                      │
                      └──0..1 ProductReservation
```

### Cart

- `id`, `userId` @unique, `createdAt`, `updatedAt`, `items`

### CartItem

| Campo | Notas |
| --- | --- |
| `id`, `cartId`, `productId` | |
| `quantity` | Decimal(18,6) |
| `price` | Float (snapshot) |
| `addedAt` | |
| `reservation` | optional 1:1 |

**No hay columna `expiresAt` en CartItem.** El campo GraphQL `CartItem.expiresAt` se resuelve desde `ProductReservation.expiresAt` donde `cartItemId = CartItem.id`.

### ProductReservation

| Campo | Notas |
| --- | --- |
| `productId`, `userId` | |
| `cartItemId?` @unique | Vínculo al ítem |
| `quantity` | |
| `expiresAt` | **DateTime requerido** — countdown UI |
| `status` | `ReservationStatus` default ACTIVE |
| `stockId?` | |

TTL típico: `SystemConfig.cartExpirationMinutes` (10 min) con refresh según flags.

### ProductStock

`totalQuantity`, `reservedQuantity`, `availableQuantity`, `minQuantity` (Decimal).

---

## Order / OrderItem / refunds

### Order (campos buyer-críticos)

| Campo | Notas |
| --- | --- |
| `orderNumber` @unique | |
| `buyerId`, `sellerId?` | |
| `status` | `OrderStatus` |
| `paymentMethod`, `paymentStatus` | TM = Transfermóvil |
| `shipping*` | name, address, city, state, zip, country, phone, identity… |
| `subtotal`, `shippingCost`, `tax`, `discount`, `total` | |
| `paidAt`, `shippedAt`, `deliveredAt`, `cancelledAt` | |
| `cancellationReason`, `cancelledById` | |
| `expiresAt?` | Plazo pago/recogida |
| `transfermovilPayment` Json? | Meta TM |
| `tmAwaitingStockReservation` | Edge pago tras cancel por vencimiento |
| `items`, `subOrders` / `rootOrderId` | Jerarquía multi-seller |
| `refundRequests` | `OrderRefundRequest` |

### OrderItem

| Campo | Notas |
| --- | --- |
| `quantity`, `priceAtPurchase` | |
| `selectedDeliveryMethod` | |
| `selectedBranchId?` | |
| `pickupPin?`, `pickupPinExpiresAt?`, `pickupPinExpirationLabel?` | Recogida |
| `externalPickup*` | Integración externa combustible/etc. |
| `product`, `order` | |

### OrderRefundRequest

Estados: `PENDING_SELLER`, `REJECTED`, `APPROVED`, `SENT_TO_TM`, `COMPLETED`, `FAILED`, `CANCELLED`. Campos: `reason`, `amount`, `eligibleUntil`, etc. Usado por mutations refund (P7 C13).

---

## Address

Prisma (nombres DB):

| Campo Prisma | Notas |
| --- | --- |
| `recipient`, `street?`, `city?`, `state?`, `zipCode`, `country` | |
| `phone?`, `name?` | `name` = etiqueta opcional (UI “etiqueta”; **no** hay campo GraphQL `label`) |
| `identityDocumentType?`, `identityCard?` | Input GraphQL prod usa **`identityCard`** (no `identityDocumentNumber`) |
| `isDefault`, `latitude?`, `longitude?` | App no pide lat/lng en CRUD buyer; `country`/`zipCode` van con defaults |
| `userId` | |
| `zipCode` | Existe en BD; **C20:** ocultar/comentar en UI (no pedir al usuario) |

`AddressInput` prod: `name?` / `recipient` / `street` / `city` / `state` / `identityCard` / `zipCode` / `country` — **no** `fullName`/`label`/`line1`. La app tipa UX en `BuyerAddress` y normaliza en `shop.ts`. Fix CRUD = **C1 / P8**.

---

## SiteAnnouncement

| Campo | Notas |
| --- | --- |
| `kind` | `NEWS` \| `WARNING` \| `ALERT` |
| `title`, `body` | |
| `isActive`, `priority` | Mayor priority primero |
| `startsAt`, `endsAt?` | Ventana |
| `acknowledgements` | `SiteAnnouncementAck` (announcementId + userId unique) |

REST: [02-api-rest.md#announcements](02-api-rest.md#announcements). Gate UI en baseline.

---

## Notification

| Campo | Notas |
| --- | --- |
| `type` | `NotificationType` enum |
| `title`, `message`, `data` Json? | |
| `read` | default false |
| `userId`, `createdAt` | |

Bandeja GraphQL + SSE gateway (eventos en vivo pueden no persistir igual). Ver [10-push-gateway.md](../../../../../../feature/2026/12/11/guias/v0.1.0/10-push-gateway.md).

---

## Wishlist (puntero — no implementar)

Existen `Wishlist` / `WishlistItem` en Prisma. **Fuera de alcance** del plan: no hay resolvers buyer activos a usar.

---

## Otros modelos (solo punteros)

| Modelo | Por qué aparece |
| --- | --- |
| `AppBuild` / `AppInstallation` | Attest / PoP app oficial |
| `SecurityBan` | Ban status |
| `VerificationToken` / `PasswordResetToken` | Email / reset |
| `LaberintoPaymentPending` | Pago alternativo |
| `TransfermovilPaymentNotification` | Webhooks TM |
| `Lottery*` | Alta demanda sorteo |
| `Category`, `UnitOfMeasure`, `BusinessBranch` | Catálogo / pickup |

---

## Implicaciones para el plan v0.1.0

| Punto / C | Campo / modelo |
| --- | --- |
| Baseline | `SiteAnnouncement*`, CI, `emailVerified` |
| P1 C19 | `ProductReservation.expiresAt` → GraphQL `CartItem.expiresAt` |
| P5 C8/C15 | Ratings, precio, `brands` → **`seller.name`** |
| P7 C13 | Order + OrderItem + OrderRefundRequest |
| P8 C1/C20 | Address CRUD; `zipCode` en BD sin UI |
| P3 C2 | Notification + unread count |
