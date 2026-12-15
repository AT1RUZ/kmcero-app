/**
 * Catálogo, carrito y direcciones (01 §2.6 / 04 §5.9).
 * Todas las operaciones pasan por `graphqlRequest` → `httpClient` (UA, Sec-Fetch, x-dp, PoP).
 */

import type {
  AddressInput,
  CreateAddressInput,
  CreateAddressVariables,
  DeleteAddressVariables,
  ProductPickupBranchesVariables,
  ProductsVariables,
  SetDefaultAddressVariables,
  ShopPageBootstrapVariables,
  SubscribeToStockVariables,
  UnsubscribeFromStockVariables,
  UpdateAddressPayload,
  UpdateAddressVariables,
  UpdateCartItemVariables,
} from './graphql';
import { graphqlRequest } from './graphqlClient';
import { API_BASE_URL, requireLoginForShop } from './config';
import { apiRequestJson } from './httpClient';
import type {
  CartReservationJob,
  FucLookupResponse,
  PaginatedProducts,
  PickupBranch,
  Product,
  ShopPageBootstrap,
  StockAvailabilityTier,
} from './types';
import { ApiError, createApiError } from './errors';
import {
  DEFAULT_ADDRESS_COUNTRY,
  DEFAULT_ADDRESS_LATITUDE,
  DEFAULT_ADDRESS_LONGITUDE,
  DEFAULT_ADDRESS_ZIP_CODE,
  isValidAddressCoords,
} from './addressValidation';
import { t, userErrorMessage } from '../i18n';
import { earliestCartItemExpiresAt } from '../lib/cartExpiry';
import { secureStorage } from '../security/secureStorage';
import { diag, diagErrorFields } from '../telemetry/logger';

export { isCubanIdCardFormat } from './addressValidation';

/** Mensaje típico del backend cuando `PUBLIC_SHOP_ENABLED` está apagado. */
const CATALOG_LOGIN_MSG_RE = /cat[aá]logo|catalog|inicia sesi[oó]n para ver/i;

/** ¿UNAUTHENTICATED de catálogo (sin JWT) → no es sesión caducada? */
export function isAnonymousCatalogAuthError(err: unknown, hadJwt: boolean): boolean {
  return (
    !hadJwt &&
    err instanceof ApiError &&
    err.code === 'UNAUTHENTICATED' &&
    CATALOG_LOGIN_MSG_RE.test(err.message)
  );
}

async function logShopCatalogFail(op: string, hadDp: boolean, err: unknown): Promise<void> {
  const hadJwt = Boolean(await secureStorage.getJwt());
  const fields = diagErrorFields(err);
  const anonymousCatalog = isAnonymousCatalogAuthError(err, hadJwt);
  if (anonymousCatalog) {
    diag('shop', 'publicShopLikelyDisabled', {
      op,
      hadDp,
      hadJwt: false,
      requireLoginForShop: requireLoginForShop(),
      message: (err instanceof ApiError ? err.message : '').slice(0, 160),
    });
  }
  diag('shop', `${op === 'ShopPageBootstrap' ? 'bootstrap' : 'products'} FAIL`, {
    op,
    hadDp,
    hadJwt,
    ...fields,
    publicShopLikelyDisabled: anonymousCatalog || undefined,
    userFacing: (anonymousCatalog
      ? t('shop_catalog_login_required')
      : userErrorMessage(err, 'shop_catalog_error')
    ).slice(0, 160),
  });
}

/* ------------------------------------------------------------------ */
/* Tipos de vitrina / carrito (selection sets concretos)              */
/* ------------------------------------------------------------------ */

export type CatalogDeliveryOption = 'PICKUP' | 'DELIVERY';

/** Producto de catálogo tal como lo pide la guía 04 §5.9. */
/** Métodos de pago del seller cuando el schema los expone en catálogo. */
export type CatalogPaymentMethod =
  | 'efectivo'
  | 'zelle'
  | 'cash'
  | 'transfermovil'
  | 'laberinto';

export type CatalogProduct = {
  id: string;
  code: string;
  title: string;
  price: number;
  images: string[];
  stockAvailabilityTier: StockAvailabilityTier | null;
  isInStock: boolean;
  highDemandReservationQueue: boolean;
  dailyMinQuantityPerUser: number | null;
  dailyMaxQuantityPerUser: number | null;
  deliveryOptions: CatalogDeliveryOption[];
  /**
   * Coste de envío del producto (`Product.shippingPrice`; alias legacy `shippingCost`).
   * Ausente si el schema/payload no lo trae.
   */
  shippingPrice?: number | null;
  /**
   * Envío gratis: flag GraphQL `freeShipping` o `shippingPrice === 0` con opción DELIVERY.
   */
  freeShipping?: boolean;
  /** Derivado de flags `seller.accepts*` del nodo catálogo (puede ir vacío). */
  paymentMethods: CatalogPaymentMethod[];
  description?: string;
  categoryName?: string;
  /** Nombre de tienda / vendedor (`seller.name`). */
  brand?: string;
  rating?: number;
  reviewCount?: number;
  unitOfMeasure?: string;
  /** Si el usuario actual está suscrito a avisos de stock de este producto. */
  isSubscribedToStock?: boolean;
};

export type ShopCategory = {
  id: string;
  name: string;
  slug: string;
  productCount?: number;
};

/** Sucursal embebida en seller del carrito (checkout PICKUP / flags de pago). */
export type CartShopSellerBranch = {
  id: string;
  name: string;
  address?: string | null;
  isDefault?: boolean;
  pickupEnabled?: boolean;
  /** Ausente = desconocido → paymentMethods cae a flags de tienda. */
  acceptsPayAtPickup?: boolean;
  acceptsEfectivo?: boolean;
  acceptsZelle?: boolean;
  acceptsTransfermovilPayment?: boolean;
  acceptsLaberintoPayment?: boolean;
};

/** Vendedor embebido en producto de carrito (métodos de pago / agrupación UI). */
export type CartShopSeller = {
  id: string;
  name: string;
  businessName?: string | null;
  avatar?: string | null;
  acceptsOnlinePayment?: boolean;
  acceptsTransfermovilPayment: boolean;
  acceptsLaberintoPayment: boolean;
  acceptsPayAtPickup: boolean;
  acceptsEfectivo: boolean;
  acceptsZelle: boolean;
  branches: CartShopSellerBranch[];
};

export type CartShopProduct = {
  id: string;
  code?: string;
  title: string;
  price: number;
  images: string[];
  /** Precio de envío unitario si el schema lo expone (md myCart / enrich catálogo). */
  shippingPrice?: number | null;
  /** Envío gratis (flag o shippingPrice === 0). */
  freeShipping?: boolean;
  stockAvailabilityTier?: StockAvailabilityTier | null;
  isInStock?: boolean;
  deliveryOptions?: CatalogDeliveryOption[];
  highDemandReservationQueue?: boolean;
  dailyMinQuantityPerUser?: number | null;
  dailyMaxQuantityPerUser?: number | null;
  seller?: CartShopSeller | null;
};

export type CartShopItem = {
  id: string;
  quantity: number;
  /** Precio unitario de línea si el payload lo trae; si no, UI usa `product.price`. */
  price?: number;
  /** TTL de reserva (GraphQL `CartItem.expiresAt` ← ProductReservation). */
  expiresAt?: string | null;
  product: CartShopProduct;
};

export type CartShop = {
  id?: string;
  items: CartShopItem[];
  /** Suma de cantidades; derivado en cliente (el schema `Cart` no expone `itemCount`). */
  itemCount: number;
  /**
   * Countdown del drawer: derivado del `expiresAt` más temprano de los ítems.
   * El schema GraphQL `Cart` raíz de prod **no** expone este campo — no pedirlo ahí.
   * Se conserva si viene en payload legado/seed opaco sin ítems con fecha.
   */
  expiresAt?: string | null;
  /** Total si viene en payload; si no, la UI suma `price * quantity`. */
  total?: number | null;
  /** Totales opcionales si el servidor los incluye (myCart rico). */
  subtotal?: number | null;
  shippingCost?: number | null;
  tax?: number | null;
};

/**
 * Vista de UI de dirección. Los nombres UX (label/fullName/line1/…) se rellenan desde
 * campos GraphQL reales (name/recipient/street/city/state/identityCard) en normalize.
 */
export type BuyerAddress = {
  id: string;
  /** Etiqueta UI ← GraphQL `name`. */
  label?: string | null;
  /** Nombre destinatario ← GraphQL `recipient`. */
  fullName?: string | null;
  phone?: string | null;
  /** Calle ← GraphQL `street`. */
  line1?: string | null;
  /** Municipio ← GraphQL `city`. */
  municipality?: string | null;
  /** Provincia ← GraphQL `state`. */
  province?: string | null;
  zipCode?: string | null;
  country?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  isDefault?: boolean;
  identityDocumentType?: string | null;
  /** Carnet ← GraphQL `identityCard`. */
  identityDocumentNumber?: string | null;
};

export type { AddressInput, CreateAddressInput, UpdateAddressPayload };

/* ------------------------------------------------------------------ */
/* Queries                                                            */
/* ------------------------------------------------------------------ */

/** Selection set alineado a 04 §5.9 (+ descripción, pago, ratings, envío para el modal). */
const CATALOG_PRODUCT_FIELDS = `
  id
  code
  title
  price
  images
  stockAvailabilityTier
  isInStock
  highDemandReservationQueue
  dailyMinQuantityPerUser
  dailyMaxQuantityPerUser
  deliveryOptions
  shippingPrice
  description
  averageRating
  reviewCount
  isSubscribedToStock
  seller {
    name
    acceptsTransfermovilPayment
    acceptsLaberintoPayment
    acceptsPayAtPickup
    acceptsEfectivo
    acceptsZelle
  }
`;

/**
 * Catálogo sin `shippingPrice` (Float! + datos null abortan bootstrap/products/product).
 * Misma razón que en carrito; degradación solo si el selection rico falla.
 */
const CATALOG_PRODUCT_FIELDS_NO_SHIPPING = `
  id
  code
  title
  price
  images
  stockAvailabilityTier
  isInStock
  highDemandReservationQueue
  dailyMinQuantityPerUser
  dailyMaxQuantityPerUser
  deliveryOptions
  description
  averageRating
  reviewCount
  isSubscribedToStock
  seller {
    name
    acceptsTransfermovilPayment
    acceptsLaberintoPayment
    acceptsPayAtPickup
    acceptsEfectivo
    acceptsZelle
  }
`;

/** Enrich checkout: shipping + delivery sin tumbar myCart (que no pide estos campos). */
const PRODUCT_SHIPPING_ENRICH_FIELDS = `
  id
  shippingPrice
  deliveryOptions
`;

const PRODUCT_SHIPPING_ENRICH_FIELDS_NO_PRICE = `
  id
  deliveryOptions
`;

function buildShopBootstrapQuery(productFields: string): string {
  return `
  query ShopPageBootstrap(
    $category: String
    $categories: [String!]
    $search: String
    $sellerId: ID
    $brands: [String!]
    $ratings: [Int]
    $featuredLimit: Int
  ) {
    shopPageBootstrap(
      category: $category
      categories: $categories
      search: $search
      sellerId: $sellerId
      brands: $brands
      ratings: $ratings
      featuredLimit: $featuredLimit
    ) {
      categories { id name slug productCount }
      featuredProducts { ${productFields} }
      productPriceBounds { min max }
    }
  }
`;
}

function buildProductsQuery(productFields: string): string {
  return `
  query ShopProducts(
    $categories: [String!]
    $minPrice: Float
    $maxPrice: Float
    $search: String
    $sortBy: String
    $sellerId: ID
    $limit: Int
    $offset: Int
    $brands: [String!]
    $ratings: [Int]
  ) {
    products(
      categories: $categories
      minPrice: $minPrice
      maxPrice: $maxPrice
      search: $search
      sortBy: $sortBy
      sellerId: $sellerId
      limit: $limit
      offset: $offset
      brands: $brands
      ratings: $ratings
    ) {
      products { ${productFields} }
      total
      page
      totalPages
      hasNextPage
    }
  }
`;
}

function buildProductQuery(fields: string): string {
  return `
  query ShopProduct($id: ID!) {
    product(id: $id) { ${fields} }
  }
`;
}

const SHOP_BOOTSTRAP_QUERY = buildShopBootstrapQuery(CATALOG_PRODUCT_FIELDS);
const SHOP_BOOTSTRAP_QUERY_NO_SHIPPING = buildShopBootstrapQuery(CATALOG_PRODUCT_FIELDS_NO_SHIPPING);
const PRODUCTS_QUERY = buildProductsQuery(CATALOG_PRODUCT_FIELDS);
const PRODUCTS_QUERY_NO_SHIPPING = buildProductsQuery(CATALOG_PRODUCT_FIELDS_NO_SHIPPING);
const PRODUCT_QUERY = buildProductQuery(CATALOG_PRODUCT_FIELDS);
const PRODUCT_QUERY_NO_SHIPPING = buildProductQuery(CATALOG_PRODUCT_FIELDS_NO_SHIPPING);

/** ¿El error GraphQL apunta a Product.shippingPrice null / campo inválido? */
function isShippingPriceSelectionError(err: unknown): boolean {
  const parts: string[] = [String(err ?? '')];
  if (err && typeof err === 'object') {
    const o = err as { message?: unknown; graphQLErrors?: unknown; errors?: unknown };
    if (o.message != null) parts.push(String(o.message));
    for (const list of [o.graphQLErrors, o.errors]) {
      if (Array.isArray(list)) {
        for (const item of list) {
          if (item && typeof item === 'object' && 'message' in item) {
            parts.push(String((item as { message?: unknown }).message));
          }
        }
      }
    }
  }
  return parts.some((p) => /shippingPrice/i.test(p));
}

const PRODUCT_SHIPPING_ENRICH_QUERY = `
  query ShopProductShippingEnrich($id: ID!) {
    product(id: $id) { ${PRODUCT_SHIPPING_ENRICH_FIELDS} }
  }
`;

const PRODUCT_SHIPPING_ENRICH_QUERY_NO_PRICE = `
  query ShopProductShippingEnrichNoPrice($id: ID!) {
    product(id: $id) { ${PRODUCT_SHIPPING_ENRICH_FIELDS_NO_PRICE} }
  }
`;

/** Expuesto a tests: catálogo pide shippingPrice; carrito no. */
export const CATALOG_SELECTION = {
  withShipping: CATALOG_PRODUCT_FIELDS,
  withoutShipping: CATALOG_PRODUCT_FIELDS_NO_SHIPPING,
} as const;

/**
 * Producto embebido en línea de carrito (drawer / mutaciones / checkout).
 * No pedir campos schema-non-null que en prod llegan null → GraphQL aborta myCart:
 * - `code` / `price` → `Product.code|price`
 * - `deliveryOptions` → `Product.deliveryOptions` (regresión carrito vacío)
 * - `shippingPrice` (checkout) → `Product.shippingPrice`
 * Precio UI: `CartItem.price` (línea) o 0. Entrega/envío: fallback cliente
 * (`availableDeliveryOptions([])` → ambos; shippingPrice ausente → 0).
 * Catálogo (`CATALOG_PRODUCT_FIELDS`) sí pide code/price/deliveryOptions.
 */
const CART_ITEM_PRODUCT = `
  id
  title
  images
  stockAvailabilityTier
  isInStock
  highDemandReservationQueue
  dailyMinQuantityPerUser
  dailyMaxQuantityPerUser
`;

/**
 * Flags de pago del seller (md §4.1 GetMyCart / §5).
 * Mid-tier: solo estos (sin branches / avatar) para sobrevivir schema parcial.
 */
const CART_SELLER_PAYMENT_FLAGS = `
  id
  name
  businessName
  acceptsTransfermovilPayment
  acceptsLaberintoPayment
  acceptsPayAtPickup
  acceptsEfectivo
  acceptsZelle
`;

/** Seller + branches para checkout (md GetMyCart); extras opcionales en rich. */
const CART_SELLER_FIELDS = `
  ${CART_SELLER_PAYMENT_FLAGS}
  avatar
  acceptsOnlinePayment
  branches {
    id
    name
    address
    isDefault
    pickupEnabled
    acceptsPayAtPickup
    acceptsEfectivo
    acceptsZelle
    acceptsTransfermovilPayment
    acceptsLaberintoPayment
  }
`;

const CART_ITEM_PRODUCT_CHECKOUT = `
  id
  title
  images
  stockAvailabilityTier
  isInStock
  highDemandReservationQueue
  dailyMinQuantityPerUser
  dailyMaxQuantityPerUser
  seller { ${CART_SELLER_FIELDS} }
`;

/** Producto checkout con seller flags pero sin branches (degradación). */
const CART_ITEM_PRODUCT_CHECKOUT_SELLER_ONLY = `
  id
  title
  images
  stockAvailabilityTier
  isInStock
  highDemandReservationQueue
  dailyMinQuantityPerUser
  dailyMaxQuantityPerUser
  seller { ${CART_SELLER_PAYMENT_FLAGS} }
`;

/**
 * Selection set de `Cart` / `myCartShop` (buyer).
 * Prod rechaza campos no presentes en el schema (validation 400):
 * - `itemCount` — no existe; count = sum(items.quantity) en cliente
 * - `expiresAt` en **Cart raíz** — no existe; sí en **CartItem** (ProductReservation)
 * - `total` — no documentado en Cart buyer; UI suma price*qty si falta
 * Pedir `id` + `items` (con `expiresAt`/`price` de línea + producto lean).
 * No pedir en product: deliveryOptions/shippingPrice/price/code (null → aborta query).
 */
const CART_SHOP_FIELDS = `
  id
  items {
    id
    quantity
    price
    expiresAt
    product { ${CART_ITEM_PRODUCT} }
  }
`;

/** Selection rica checkout (md `myCart`); product null-safe + seller/flags. */
const CART_CHECKOUT_FIELDS = `
  id
  items {
    id
    quantity
    price
    expiresAt
    product { ${CART_ITEM_PRODUCT_CHECKOUT} }
  }
`;

/** Mid-tier: flags de tienda sin branches (si rich falla por schema/nulls). */
const CART_CHECKOUT_SELLER_ONLY_FIELDS = `
  id
  items {
    id
    quantity
    price
    expiresAt
    product { ${CART_ITEM_PRODUCT_CHECKOUT_SELLER_ONLY} }
  }
`;

/**
 * `CartReservationJob` buyer (poll + job en updateCartItem).
 * Docs oficiales citan `position`, pero prod lo rechaza (como itemCount/expiresAt en Cart).
 * Mínimo estable: `id` + `status` + `errorMessage` (mensaje en FAILED).
 */
const CART_JOB_FIELDS = `
  id
  status
  errorMessage
`;

const MY_CART_SHOP_QUERY = `
  query MyCartShop {
    myCartShop { ${CART_SHOP_FIELDS} }
  }
`;

/**
 * Checkout primario: `myCart` (md §4.1 GetMyCart), no `myCartShop` (drawer lean).
 * Producto sin price/code/deliveryOptions/shippingPrice (null aborta en prod).
 */
const MY_CART_CHECKOUT_QUERY = `
  query MyCartCheckout {
    myCart { ${CART_CHECKOUT_FIELDS} }
  }
`;

const MY_CART_CHECKOUT_SELLER_ONLY_QUERY = `
  query MyCartCheckoutSellerOnly {
    myCart { ${CART_CHECKOUT_SELLER_ONLY_FIELDS} }
  }
`;

/** Fallback si `myCart` no acepta seller nested: mismos flags vía myCartShop. */
const MY_CART_SHOP_CHECKOUT_SELLER_ONLY_QUERY = `
  query MyCartShopCheckoutSellerOnly {
    myCartShop { ${CART_CHECKOUT_SELLER_ONLY_FIELDS} }
  }
`;

/** Fragments / queries de carrito (tests de selection null-safe). */
export const CART_PRODUCT_FIELDS = {
  lean: CART_ITEM_PRODUCT,
  checkout: CART_ITEM_PRODUCT_CHECKOUT,
  checkoutSellerOnly: CART_ITEM_PRODUCT_CHECKOUT_SELLER_ONLY,
} as const;

export const CART_QUERIES = {
  myCartShop: MY_CART_SHOP_QUERY,
  myCartCheckout: MY_CART_CHECKOUT_QUERY,
  myCartCheckoutSellerOnly: MY_CART_CHECKOUT_SELLER_ONLY_QUERY,
  myCartShopCheckoutSellerOnly: MY_CART_SHOP_CHECKOUT_SELLER_ONLY_QUERY,
} as const;

const CART_JOB_QUERY = `
  query CartReservationJob($id: ID!) {
    cartReservationJob(id: $id) { ${CART_JOB_FIELDS} }
  }
`;

const UPDATE_CART_ITEM_MUTATION = `
  mutation UpdateCartItem($input: UpdateCartItemInput!) {
    updateCartItem(input: $input) {
      cart { ${CART_SHOP_FIELDS} }
      job { ${CART_JOB_FIELDS} }
    }
  }
`;

const REMOVE_FROM_CART_MUTATION = `
  mutation RemoveFromCart($cartItemId: ID!) {
    removeFromCart(cartItemId: $cartItemId) { ${CART_SHOP_FIELDS} }
  }
`;

/**
 * Selection set = campos GraphQL/Prisma reales (04 §Address).
 * Prod rechaza aliases inventados: label, fullName, line1, municipality, province,
 * identityDocumentNumber. UI mapea en `normalizeBuyerAddress` / formularios.
 */
const ADDRESS_FIELDS = `
  id
  name
  recipient
  phone
  street
  city
  state
  zipCode
  country
  latitude
  longitude
  identityDocumentType
  identityCard
  isDefault
`;


const MY_ADDRESSES_QUERY = `
  query MyAddresses {
    myAddresses { ${ADDRESS_FIELDS} }
  }
`;

const CREATE_ADDRESS_MUTATION = `
  mutation CreateAddress($input: AddressInput!) {
    createAddress(input: $input) { ${ADDRESS_FIELDS} }
  }
`;

const UPDATE_ADDRESS_MUTATION = `
  mutation UpdateAddress($id: ID!, $input: AddressInput!) {
    updateAddress(id: $id, input: $input) { ${ADDRESS_FIELDS} }
  }
`;

/** Documentos GraphQL de dirección (tests / diagnóstico). */
export const ADDRESS_MUTATIONS = {
  create: CREATE_ADDRESS_MUTATION,
  update: UPDATE_ADDRESS_MUTATION,
} as const;

const DELETE_ADDRESS_MUTATION = `
  mutation DeleteAddress($id: ID!) {
    deleteAddress(id: $id)
  }
`;

const SET_DEFAULT_ADDRESS_MUTATION = `
  mutation SetDefaultAddress($id: ID!) {
    setDefaultAddress(id: $id) { ${ADDRESS_FIELDS} }
  }
`;

/* ------------------------------------------------------------------ */
/* Normalización (anti-poison: stock solo del servidor)               */
/* ------------------------------------------------------------------ */

function asString(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function asNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Acepta number o string numérico (algunos payloads opacos serializan qty como string). */
function asLooseNumber(v: unknown, fallback = 0): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return fallback;
}

function asNullableNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/** Schema GraphQL: `ratings: [Int]` — redondea floats de UI a enteros. */
function asRatingInts(ratings: number[] | undefined): number[] | undefined {
  if (!ratings?.length) return undefined;
  return ratings
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    .map((n) => Math.round(n));
}

function asStringArray(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}

function asDeliveryOptions(v: unknown): CatalogDeliveryOption[] {
  if (!Array.isArray(v)) return [];
  const out: CatalogDeliveryOption[] = [];
  for (const x of v) {
    if (x === 'PICKUP') out.push('PICKUP');
    else if (x === 'DELIVERY' || x === 'SHIPPING') out.push('DELIVERY');
  }
  return out;
}

function asTier(v: unknown): StockAvailabilityTier | null {
  if (v === 'AVAILABLE' || v === 'LOW' || v === 'OUT') return v;
  return null;
}

/** Normaliza un nodo producto GraphQL a `CatalogProduct` (stock solo del server). */
export function normalizeCatalogProduct(raw: Product | Record<string, unknown> | null | undefined): CatalogProduct | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id);
  if (!id) return null;

  const title = asString(r.title) || asString(r.name) || asString(r.code) || 'Producto';
  const tier = asTier(r.stockAvailabilityTier);
  const isInStock = typeof r.isInStock === 'boolean' ? r.isInStock : tier !== 'OUT';

  const category = r.category;
  let categoryName: string | undefined;
  if (category && typeof category === 'object') {
    categoryName = asString((category as { name?: unknown }).name) || undefined;
  } else if (typeof r.categoryName === 'string') {
    categoryName = r.categoryName;
  }

  // Filtro GraphQL `brands` = seller.name (no hay Product.brand en schema).
  const seller = r.seller;
  let brand = asString(r.brand) || undefined;
  let paymentMethods: CatalogPaymentMethod[] = [];
  if (seller && typeof seller === 'object') {
    const s = seller as Record<string, unknown>;
    brand = brand || asString(s.name) || undefined;
    paymentMethods = paymentMethodsFromSellerFlags(s);
  }

  const deliveryOptions = asDeliveryOptions(r.deliveryOptions);
  // Preferir shippingPrice; alias shippingCost (Order/Cart naming en algunos payloads).
  const shippingPrice =
    asNullableNumber(r.shippingPrice) ?? asNullableNumber(r.shippingCost);
  const freeShippingFlag = r.freeShipping === true;
  const hasDelivery = deliveryOptions.includes('DELIVERY');
  const freeShipping =
    freeShippingFlag || (hasDelivery && shippingPrice === 0) || undefined;

  const isSubscribedToStock = r.isSubscribedToStock === true;

  return {
    id,
    code: asString(r.code),
    title,
    price: asNumber(r.price),
    images: asStringArray(r.images),
    stockAvailabilityTier: tier,
    isInStock,
    highDemandReservationQueue: Boolean(r.highDemandReservationQueue),
    dailyMinQuantityPerUser: asNullableNumber(r.dailyMinQuantityPerUser),
    dailyMaxQuantityPerUser: asNullableNumber(r.dailyMaxQuantityPerUser),
    deliveryOptions,
    ...(shippingPrice != null ? { shippingPrice } : {}),
    ...(freeShipping ? { freeShipping: true } : {}),
    paymentMethods,
    description: asString(r.description) || undefined,
    categoryName,
    brand,
    rating:
      asNullableNumber(r.rating) ?? asNullableNumber(r.averageRating) ?? undefined,
    reviewCount: asNullableNumber(r.reviewCount) ?? undefined,
    unitOfMeasure: asString(r.unitOfMeasure) || undefined,
    isSubscribedToStock,
  };
}

/** Orden alineado a checkout: Efectivo → Zelle → POS → Transfermóvil → Laberinto. */
export function paymentMethodsFromSellerFlags(
  flags: Record<string, unknown> | null | undefined,
): CatalogPaymentMethod[] {
  if (!flags) return [];
  const out: CatalogPaymentMethod[] = [];
  if (flags.acceptsEfectivo === true) out.push('efectivo');
  if (flags.acceptsZelle === true) out.push('zelle');
  if (flags.acceptsPayAtPickup === true) out.push('cash');
  if (flags.acceptsTransfermovilPayment === true) out.push('transfermovil');
  if (flags.acceptsLaberintoPayment === true) out.push('laberinto');
  return out;
}

export function resolveMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const path = pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`;
  return `${API_BASE_URL}${path}`;
}

/** Campos seguros para diag (sin títulos/ids completos). */
export function cartDiagFields(cart: CartShop): Record<string, unknown> {
  return {
    itemCount: cart.itemCount,
    itemsLen: cart.items.length,
    total: cart.total ?? null,
    hasCartId: Boolean(cart.id),
    hasExpires: Boolean(cart.expiresAt),
    itemsWithExpires: cart.items.filter((i) => Boolean(i.expiresAt)).length,
  };
}

function rawCartItemsArray(r: Record<string, unknown>): unknown[] {
  if (Array.isArray(r.items)) return r.items;
  if (Array.isArray(r.cartItems)) return r.cartItems;
  if (Array.isArray(r.lines)) return r.lines;
  return [];
}

function asBoolFlag(v: unknown, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

/** Solo boolean real; ausente/null → undefined (no inventar false en branch). */
function asOptionalBoolFlag(v: unknown): boolean | undefined {
  return typeof v === 'boolean' ? v : undefined;
}

/** ¿El carrito trae al menos un seller con flags de pago? (checkout usable). */
export function cartHasPaymentSellers(cart: CartShop | null | undefined): boolean {
  if (!cart?.items.length) return false;
  return cart.items.some((line) => Boolean(line.product.seller?.id));
}

function normalizeCartSellerBranch(raw: unknown): CartShopSellerBranch | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id);
  const name = asString(r.name);
  if (!id || !name) return null;
  return {
    id,
    name,
    address: asString(r.address) || null,
    isDefault: asOptionalBoolFlag(r.isDefault),
    pickupEnabled: typeof r.pickupEnabled === 'boolean' ? r.pickupEnabled : undefined,
    acceptsPayAtPickup: asOptionalBoolFlag(r.acceptsPayAtPickup),
    acceptsEfectivo: asOptionalBoolFlag(r.acceptsEfectivo),
    acceptsZelle: asOptionalBoolFlag(r.acceptsZelle),
    acceptsTransfermovilPayment: asOptionalBoolFlag(r.acceptsTransfermovilPayment),
    acceptsLaberintoPayment: asOptionalBoolFlag(r.acceptsLaberintoPayment),
  };
}

function normalizeCartSeller(raw: unknown): CartShopSeller | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id);
  const name = asString(r.name) || asString(r.businessName);
  if (!id || !name) return null;
  const branchesRaw = Array.isArray(r.branches) ? r.branches : [];
  const branches = branchesRaw
    .map(normalizeCartSellerBranch)
    .filter((b): b is CartShopSellerBranch => b !== null);
  return {
    id,
    name,
    businessName: asString(r.businessName) || null,
    avatar: asString(r.avatar) || null,
    acceptsOnlinePayment:
      typeof r.acceptsOnlinePayment === 'boolean' ? r.acceptsOnlinePayment : undefined,
    acceptsTransfermovilPayment: asBoolFlag(r.acceptsTransfermovilPayment),
    acceptsLaberintoPayment: asBoolFlag(r.acceptsLaberintoPayment),
    acceptsPayAtPickup: asBoolFlag(r.acceptsPayAtPickup),
    acceptsEfectivo: asBoolFlag(r.acceptsEfectivo),
    acceptsZelle: asBoolFlag(r.acceptsZelle),
    branches,
  };
}

function normalizeCartLineProduct(row: Record<string, unknown>): CartShopProduct | null {
  const rawProduct = (row.product ?? row.productSnapshot ?? row.catalogProduct) as
    | Record<string, unknown>
    | null
    | undefined;
  const nested = normalizeCatalogProduct(rawProduct as Product | null | undefined);
  if (nested) {
    // Preferir title/name/code reales del payload; si no hay, id (no el placeholder "Producto").
    const code =
      asString(rawProduct?.code).trim() || nested.code.trim() || undefined;
    const title =
      asString(rawProduct?.title) ||
      asString(rawProduct?.name) ||
      code ||
      nested.id;
    const shippingPrice =
      asNullableNumber(rawProduct?.shippingPrice) ??
      asNullableNumber(rawProduct?.shippingCost) ??
      (typeof nested.shippingPrice === 'number' ? nested.shippingPrice : null);
    const freeShipping =
      rawProduct?.freeShipping === true || nested.freeShipping === true || shippingPrice === 0;
    const seller = normalizeCartSeller(rawProduct?.seller);
    // Preferir precio explícito del producto; si viene null/ausente (selection omite price),
    // usar precio de línea; si tampoco, 0 — nunca tumbar la línea.
    const productPriceRaw = rawProduct?.price;
    const price =
      productPriceRaw != null && productPriceRaw !== ''
        ? asLooseNumber(productPriceRaw, 0)
        : asLooseNumber(row.price, asLooseNumber(nested.price, 0));
    return {
      id: nested.id,
      code,
      title,
      price,
      images: nested.images,
      ...(shippingPrice != null ? { shippingPrice } : {}),
      ...(freeShipping && nested.deliveryOptions.includes('DELIVERY')
        ? { freeShipping: true as const }
        : {}),
      stockAvailabilityTier: nested.stockAvailabilityTier,
      isInStock: nested.isInStock,
      deliveryOptions: nested.deliveryOptions,
      highDemandReservationQueue: nested.highDemandReservationQueue,
      dailyMinQuantityPerUser: nested.dailyMinQuantityPerUser,
      dailyMaxQuantityPerUser: nested.dailyMaxQuantityPerUser,
      ...(seller ? { seller } : {}),
    };
  }
  // Fallback: línea plana con productId / title / price (respuesta opaca addToCart).
  const id = asString(row.productId) || asString(row.product_id);
  if (!id) return null;
  const code = asString(row.code).trim() || undefined;
  return {
    id,
    code,
    title: asString(row.title) || asString(row.name) || code || id,
    price: asLooseNumber(row.price, 0),
    images: asStringArray(row.images),
    highDemandReservationQueue: Boolean(row.highDemandReservationQueue),
    dailyMinQuantityPerUser: asNullableNumber(row.dailyMinQuantityPerUser),
    dailyMaxQuantityPerUser: asNullableNumber(row.dailyMaxQuantityPerUser),
  };
}

/**
 * Normaliza `myCartShop` / `cart` de mutaciones a `CartShop`.
 * Tolera alias (`cartItems`/`lines`, `cartItemId`, producto anidado o plano).
 */
export function normalizeCartShop(raw: unknown): CartShop {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const itemsRaw = rawCartItemsArray(r);
  const items: CartShopItem[] = [];
  let skipped = 0;
  for (const it of itemsRaw) {
    if (!it || typeof it !== 'object') {
      skipped += 1;
      continue;
    }
    const row = it as Record<string, unknown>;
    const id = asString(row.id) || asString(row.cartItemId) || asString(row.cart_item_id);
    const product = normalizeCartLineProduct(row);
    if (!id || !product) {
      skipped += 1;
      continue;
    }
    const linePrice = asNullableNumber(row.price);
    const lineExpires =
      typeof row.expiresAt === 'string'
        ? row.expiresAt
        : row.expiresAt === null
          ? null
          : undefined;
    items.push({
      id,
      quantity: Math.max(1, Math.floor(asLooseNumber(row.quantity, 1))),
      ...(linePrice != null ? { price: linePrice } : {}),
      ...(lineExpires !== undefined ? { expiresAt: lineExpires } : {}),
      product,
    });
  }
  const itemCountRaw = asNullableNumber(r.itemCount);
  const itemCount = itemCountRaw ?? items.reduce((n, i) => n + i.quantity, 0);
  if (itemsRaw.length > 0 && items.length === 0) {
    diag('cart', 'myCart map empty', {
      rawItemsLen: itemsRaw.length,
      skipped,
      rawKeys: Object.keys(r).slice(0, 12),
    });
  }
  const fromItems = earliestCartItemExpiresAt(items);
  const legacyCartExpires =
    typeof r.expiresAt === 'string' ? r.expiresAt : r.expiresAt === null ? null : undefined;
  return {
    id: asString(r.id) || undefined,
    items,
    itemCount,
    // Preferir el mínimo de líneas (paridad web); legado Cart.expiresAt solo si no hay fechas de ítem.
    expiresAt: fromItems ?? legacyCartExpires,
    total: asNullableNumber(r.total),
    subtotal: asNullableNumber(r.subtotal),
    shippingCost: asNullableNumber(r.shippingCost),
    tax: asNullableNumber(r.tax),
  };
}

function normalizeCategories(raw: unknown): ShopCategory[] {
  if (!Array.isArray(raw)) return [];
  const out: ShopCategory[] = [];
  for (const c of raw) {
    if (!c || typeof c !== 'object') continue;
    const row = c as Record<string, unknown>;
    const id = asString(row.id) || asString(row.slug);
    const name = asString(row.name);
    if (!id || !name) continue;
    out.push({
      id,
      name,
      slug: asString(row.slug) || id,
      productCount: asNullableNumber(row.productCount) ?? undefined,
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* API                                                                */
/* ------------------------------------------------------------------ */

async function requestShopPageBootstrap(
  query: string,
  vars: ShopPageBootstrapVariables,
): Promise<{
  categories: ShopCategory[];
  featuredProducts: CatalogProduct[];
  productPriceBounds: { min: number; max: number };
}> {
  const data = await graphqlRequest<
    { shopPageBootstrap: ShopPageBootstrap },
    ShopPageBootstrapVariables
  >({
    query,
    operationName: 'ShopPageBootstrap',
    variables: {
      ...vars,
      ratings: asRatingInts(vars.ratings),
    },
    withAuth: true,
  });
  const boot = data.shopPageBootstrap;
  const featured = (boot?.featuredProducts ?? [])
    .map((p) => normalizeCatalogProduct(p))
    .filter((p): p is CatalogProduct => p !== null);
  const categories = normalizeCategories(boot?.categories);
  return {
    categories,
    featuredProducts: featured,
    productPriceBounds: {
      min: asNumber(boot?.productPriceBounds?.min),
      max: asNumber(boot?.productPriceBounds?.max),
    },
  };
}

export async function fetchShopPageBootstrap(
  vars: ShopPageBootstrapVariables = {},
): Promise<{
  categories: ShopCategory[];
  featuredProducts: CatalogProduct[];
  productPriceBounds: { min: number; max: number };
}> {
  const hadDp = Boolean(await secureStorage.getDevicePass());
  diag('shop', 'bootstrap start', { op: 'ShopPageBootstrap', hadDp });
  try {
    const result = await requestShopPageBootstrap(SHOP_BOOTSTRAP_QUERY, vars);
    diag('shop', 'bootstrap OK', {
      op: 'ShopPageBootstrap',
      hadDp,
      categories: result.categories.length,
      featured: result.featuredProducts.length,
      shipping: true,
    });
    return result;
  } catch (err) {
    if (isShippingPriceSelectionError(err)) {
      diag('shop', 'bootstrap shippingPrice FAIL → no shipping', diagErrorFields(err));
      try {
        const result = await requestShopPageBootstrap(SHOP_BOOTSTRAP_QUERY_NO_SHIPPING, vars);
        diag('shop', 'bootstrap OK', {
          op: 'ShopPageBootstrap',
          hadDp,
          categories: result.categories.length,
          featured: result.featuredProducts.length,
          shipping: false,
        });
        return result;
      } catch (err2) {
        await logShopCatalogFail('ShopPageBootstrap', hadDp, err2);
        throw err2;
      }
    }
    await logShopCatalogFail('ShopPageBootstrap', hadDp, err);
    throw err;
  }
}

/**
 * Nombres de tienda (`seller.name`) del catálogo completo.
 * El filtro GraphQL `brands` filtra por vendedor; la UI lo muestra como «Tiendas».
 * Página con limit 48 hasta agotar `hasNextPage` (tope de seguridad ~100 páginas).
 */
const CATALOG_STORE_NAMES_QUERY = `
  query CatalogStoreNames($limit: Int, $offset: Int) {
    products(limit: $limit, offset: $offset) {
      products { seller { name } }
      hasNextPage
    }
  }
`;

export async function fetchAllCatalogStoreNames(): Promise<string[]> {
  const names = new Set<string>();
  const limit = 48;
  let offset = 0;
  const maxPages = 100;

  for (let page = 0; page < maxPages; page += 1) {
    const data = await graphqlRequest<{
      products: {
        products: Array<{ seller?: { name?: string | null } | null } | null> | null;
        hasNextPage?: boolean | null;
      } | null;
    }>({
      query: CATALOG_STORE_NAMES_QUERY,
      operationName: 'CatalogStoreNames',
      variables: { limit, offset },
      withAuth: true,
    });
    const rows = data.products?.products ?? [];
    for (const row of rows) {
      const name = asString(row?.seller?.name)?.trim();
      if (name) names.add(name);
    }
    if (!data.products?.hasNextPage) break;
    offset += limit;
    if (offset > 10_000) break;
  }

  return [...names].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

async function requestProducts(
  query: string,
  vars: ProductsVariables,
): Promise<{
  products: CatalogProduct[];
  total: number;
  page: number;
  totalPages: number;
  hasNextPage: boolean;
}> {
  const data = await graphqlRequest<{ products: PaginatedProducts }, ProductsVariables>({
    query,
    operationName: 'ShopProducts',
    variables: {
      ...vars,
      ratings: asRatingInts(vars.ratings),
      limit: Math.min(vars.limit ?? 24, 48),
      offset: Math.min(vars.offset ?? 0, 10_000),
    },
    withAuth: true,
  });
  const page = data.products;
  const products = (page?.products ?? [])
    .map((p) => normalizeCatalogProduct(p))
    .filter((p): p is CatalogProduct => p !== null);
  return {
    products,
    total: asNumber(page?.total, products.length),
    page: asNumber(page?.page, 1),
    totalPages: asNumber(page?.totalPages, 1),
    hasNextPage: Boolean(page?.hasNextPage),
  };
}

export async function fetchProducts(
  vars: ProductsVariables = {},
): Promise<{ products: CatalogProduct[]; total: number; page: number; totalPages: number; hasNextPage: boolean }> {
  const hadDp = Boolean(await secureStorage.getDevicePass());
  diag('shop', 'products start', { op: 'ShopProducts', hadDp });
  try {
    const result = await requestProducts(PRODUCTS_QUERY, vars);
    diag('shop', 'products OK', {
      op: 'ShopProducts',
      hadDp,
      count: result.products.length,
      total: result.total,
      shipping: true,
    });
    return result;
  } catch (err) {
    if (isShippingPriceSelectionError(err)) {
      diag('shop', 'products shippingPrice FAIL → no shipping', diagErrorFields(err));
      try {
        const result = await requestProducts(PRODUCTS_QUERY_NO_SHIPPING, vars);
        diag('shop', 'products OK', {
          op: 'ShopProducts',
          hadDp,
          count: result.products.length,
          total: result.total,
          shipping: false,
        });
        return result;
      } catch (err2) {
        await logShopCatalogFail('ShopProducts', hadDp, err2);
        throw err2;
      }
    }
    await logShopCatalogFail('ShopProducts', hadDp, err);
    throw err;
  }
}

export async function fetchProduct(id: string): Promise<CatalogProduct> {
  try {
    const data = await graphqlRequest<{ product: Product | null }>({
      query: PRODUCT_QUERY,
      operationName: 'ShopProduct',
      variables: { id },
      withAuth: true,
    });
    const product = normalizeCatalogProduct(data.product);
    if (!product) throw createApiError('UNKNOWN', 'Producto no encontrado');
    return product;
  } catch (err) {
    if (!isShippingPriceSelectionError(err)) throw err;
    const data = await graphqlRequest<{ product: Product | null }>({
      query: PRODUCT_QUERY_NO_SHIPPING,
      operationName: 'ShopProduct',
      variables: { id },
      withAuth: true,
    });
    const product = normalizeCatalogProduct(data.product);
    if (!product) throw createApiError('UNKNOWN', 'Producto no encontrado');
    return product;
  }
}

type ProductShippingEnrich = {
  shippingPrice?: number | null;
  freeShipping?: boolean;
  deliveryOptions?: CatalogDeliveryOption[];
};

async function fetchProductShippingEnrich(id: string): Promise<ProductShippingEnrich | null> {
  try {
    const data = await graphqlRequest<{ product: Product | null }>({
      query: PRODUCT_SHIPPING_ENRICH_QUERY,
      operationName: 'ShopProductShippingEnrich',
      variables: { id },
      withAuth: true,
    });
    const product = normalizeCatalogProduct(data.product);
    if (!product) return null;
    return {
      ...(product.shippingPrice != null ? { shippingPrice: product.shippingPrice } : {}),
      ...(product.freeShipping ? { freeShipping: true } : {}),
      deliveryOptions: product.deliveryOptions,
    };
  } catch (err) {
    if (!isShippingPriceSelectionError(err)) {
      diag('cart', 'shippingEnrich FAIL', { idLen: id.length, ...diagErrorFields(err) });
      return null;
    }
    try {
      const data = await graphqlRequest<{ product: Product | null }>({
        query: PRODUCT_SHIPPING_ENRICH_QUERY_NO_PRICE,
        operationName: 'ShopProductShippingEnrichNoPrice',
        variables: { id },
        withAuth: true,
      });
      const product = normalizeCatalogProduct(data.product);
      if (!product) return null;
      return { deliveryOptions: product.deliveryOptions };
    } catch (err2) {
      diag('cart', 'shippingEnrich lean FAIL', { idLen: id.length, ...diagErrorFields(err2) });
      return null;
    }
  }
}

/**
 * Completa `shippingPrice` / `deliveryOptions` del carrito vía `product(id)`.
 * myCart no puede pedir esos campos (null aborta); el catálogo sí.
 */
export async function enrichCartShippingFromCatalog(cart: CartShop): Promise<CartShop> {
  const needIds = [
    ...new Set(
      cart.items
        .filter((line) => {
          const p = line.product;
          const missingShip = typeof p.shippingPrice !== 'number';
          const missingOpts = !p.deliveryOptions || p.deliveryOptions.length === 0;
          return missingShip || missingOpts;
        })
        .map((line) => line.product.id),
    ),
  ];
  if (needIds.length === 0) return cart;

  const enrichments = await Promise.all(
    needIds.map(async (id) => [id, await fetchProductShippingEnrich(id)] as const),
  );
  const byId = new Map(enrichments.filter(([, e]) => e != null) as [string, ProductShippingEnrich][]);
  if (byId.size === 0) return cart;

  diag('cart', 'shippingEnrich OK', { requested: needIds.length, got: byId.size });

  return {
    ...cart,
    items: cart.items.map((line) => {
      const extra = byId.get(line.product.id);
      if (!extra) return line;
      const deliveryOptions =
        line.product.deliveryOptions && line.product.deliveryOptions.length > 0
          ? line.product.deliveryOptions
          : extra.deliveryOptions ?? line.product.deliveryOptions;
      const shippingPrice =
        typeof line.product.shippingPrice === 'number'
          ? line.product.shippingPrice
          : extra.shippingPrice;
      const hasDelivery = (deliveryOptions ?? []).includes('DELIVERY');
      const freeShipping =
        line.product.freeShipping === true ||
        extra.freeShipping === true ||
        (hasDelivery && shippingPrice === 0);
      return {
        ...line,
        product: {
          ...line.product,
          ...(deliveryOptions ? { deliveryOptions } : {}),
          ...(typeof shippingPrice === 'number' ? { shippingPrice } : {}),
          ...(freeShipping ? { freeShipping: true } : {}),
        },
      };
    }),
  };
}

export async function fetchMyCartShop(): Promise<CartShop> {
  diag('cart', 'myCart start', { op: 'MyCartShop' });
  try {
    const data = await graphqlRequest<{ myCartShop: unknown }>({
      query: MY_CART_SHOP_QUERY,
      operationName: 'MyCartShop',
      withAuth: true,
    });
    const cart = normalizeCartShop(data.myCartShop);
    diag('cart', 'myCart OK', cartDiagFields(cart));
    return cart;
  } catch (err) {
    diag('cart', 'myCart FAIL', diagErrorFields(err));
    throw err;
  }
}

async function fetchCheckoutCartTier(
  query: string,
  operationName: string,
  rootField: 'myCart' | 'myCartShop',
): Promise<CartShop> {
  const data = await graphqlRequest<Record<string, unknown>>({
    query,
    operationName,
    withAuth: true,
  });
  return normalizeCartShop(data[rootField]);
}

/**
 * Carrito con seller/flags de pago para checkout (md §4.1 `myCart`).
 * Degradación: rich → seller-only `myCart` → seller-only `myCartShop` → lean.
 * Tras cargar, enriquece shippingPrice/deliveryOptions vía `product(id)` (myCart no puede pedirlos).
 */
export async function fetchCheckoutCart(): Promise<CartShop> {
  diag('cart', 'checkoutCart start', { op: 'MyCartCheckout' });
  let cart: CartShop;
  try {
    cart = await fetchCheckoutCartTier(
      MY_CART_CHECKOUT_QUERY,
      'MyCartCheckout',
      'myCart',
    );
    diag('cart', 'checkoutCart OK', {
      ...cartDiagFields(cart),
      tier: 'rich',
      hasSellers: cartHasPaymentSellers(cart),
    });
  } catch (err) {
    diag('cart', 'checkoutCart rich FAIL → seller-only myCart', diagErrorFields(err));
    try {
      cart = await fetchCheckoutCartTier(
        MY_CART_CHECKOUT_SELLER_ONLY_QUERY,
        'MyCartCheckoutSellerOnly',
        'myCart',
      );
      diag('cart', 'checkoutCart OK', {
        ...cartDiagFields(cart),
        tier: 'sellerOnlyMyCart',
        hasSellers: cartHasPaymentSellers(cart),
      });
    } catch (err2) {
      diag('cart', 'checkoutCart seller-only myCart FAIL → myCartShop', diagErrorFields(err2));
      try {
        cart = await fetchCheckoutCartTier(
          MY_CART_SHOP_CHECKOUT_SELLER_ONLY_QUERY,
          'MyCartShopCheckoutSellerOnly',
          'myCartShop',
        );
        diag('cart', 'checkoutCart OK', {
          ...cartDiagFields(cart),
          tier: 'sellerOnlyMyCartShop',
          hasSellers: cartHasPaymentSellers(cart),
        });
      } catch (err3) {
        diag('cart', 'checkoutCart seller-only myCartShop FAIL → lean', diagErrorFields(err3));
        cart = await fetchMyCartShop();
      }
    }
  }
  return enrichCartShippingFromCatalog(cart);
}

const PRODUCT_PICKUP_BRANCHES_QUERY = `
  query GetProductPickupBranches($productId: ID!) {
    productPickupBranches(productId: $productId) {
      id
      name
      address
      isDefault
      schedule
      acceptsPayAtPickup
      acceptsEfectivo
      acceptsZelle
      acceptsTransfermovilPayment
      acceptsLaberintoPayment
    }
  }
`;

export type ProductReviewItem = {
  id: string;
  rating: number;
  /** Asunto/título si el backend lo expone. */
  title?: string;
  comment: string;
  /** Nombre visible del autor (`user.name` u equivalentes). */
  authorName: string;
  /** Id del autor si el schema lo expone (`user.id`); sirve para editar la propia reseña. */
  authorUserId?: string;
  /** Fecha ya formateada corta para UI; vacía si no hay timestamp. */
  createdAtLabel: string;
};

/** Selection alineado a listado (`comment` + autor `user { id name }`). */
const PRODUCT_REVIEWS_QUERY = `
  query ProductReviews($productId: ID!, $limit: Int, $offset: Int) {
    productReviews(productId: $productId, limit: $limit, offset: $offset) {
      id
      rating
      comment
      createdAt
      user { id name }
    }
  }
`;

function asReviewUser(row: Record<string, unknown>): { name: string; id?: string } {
  const user = row.user;
  if (user && typeof user === 'object') {
    const u = user as { id?: unknown; name?: unknown };
    const name = asString(u.name);
    const id = asString(u.id) || undefined;
    if (name || id) {
      return {
        name:
          name ||
          asString(row.authorName) ||
          asString(row.reviewerName) ||
          asString(row.userName) ||
          t('product_modal_review_anonymous'),
        ...(id ? { id } : {}),
      };
    }
  }
  return {
    name:
      asString(row.authorName) ||
      asString(row.reviewerName) ||
      asString(row.userName) ||
      t('product_modal_review_anonymous'),
  };
}

function asReviewTitle(row: Record<string, unknown>): string | undefined {
  const title =
    asString(row.title) || asString(row.subject) || asString(row.summary) || '';
  return title || undefined;
}

function asReviewComment(row: Record<string, unknown>): string {
  return (
    asString(row.comment) ||
    asString(row.content) ||
    asString(row.body) ||
    asString(row.text) ||
    asString(row.reviewText) ||
    ''
  );
}

function formatReviewDate(raw: unknown): string {
  const s = asString(raw);
  if (!s) return '';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return s.slice(0, 10);
  }
}

function normalizeProductReview(raw: unknown): ProductReviewItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  // Payload anidado tipo `{ review: { ... } }` en algunas mutaciones.
  const nested = r.review;
  const row =
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? (nested as Record<string, unknown>)
      : r;
  const id = asString(row.id);
  if (!id) return null;
  const rating = asNullableNumber(row.rating) ?? asNullableNumber(row.average_rating) ?? 0;
  const title = asReviewTitle(row);
  const author = asReviewUser(row);
  return {
    id,
    rating: Math.max(0, Math.min(5, rating)),
    ...(title ? { title } : {}),
    comment: asReviewComment(row),
    authorName: author.name,
    ...(author.id ? { authorUserId: author.id } : {}),
    createdAtLabel: formatReviewDate(row.createdAt ?? row.createdOn ?? row.created_at),
  };
}

function isGraphqlSchemaMismatch(err: unknown): boolean {
  return err instanceof ApiError && err.serverCode === 'GRAPHQL_VALIDATION_FAILED';
}

function graphqlMessageMentions(err: unknown, ...needles: string[]): boolean {
  const msg = (err instanceof ApiError ? err.message : String(err ?? '')).toLowerCase();
  return needles.some((n) => msg.includes(n.toLowerCase()));
}

/** Reseñas públicas del producto (`productReviews`). */
export async function fetchProductReviews(
  productId: string,
  opts?: { limit?: number; offset?: number },
): Promise<ProductReviewItem[]> {
  const data = await graphqlRequest<
    { productReviews: unknown },
    { productId: string; limit?: number; offset?: number }
  >({
    query: PRODUCT_REVIEWS_QUERY,
    operationName: 'ProductReviews',
    variables: {
      productId,
      limit: opts?.limit ?? 8,
      offset: opts?.offset ?? 0,
    },
    withAuth: true,
  });
  const raw = data.productReviews;
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
      ? ((raw as { items: unknown[] }).items)
      : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)
        ? ((raw as { data: unknown[] }).data)
        : [];
  const out: ProductReviewItem[] = [];
  for (const row of list) {
    const item = normalizeProductReview(row);
    if (item) out.push(item);
  }
  return out;
}

/**
 * Selection set best-effort: inventario (`createReview` / `canReviewProduct`) sin args
 * documentados en guías del plan; input `{ productId, rating, comment|body, title|subject? }`.
 */
const CAN_REVIEW_PRODUCT_QUERY = `
  query CanReviewProduct($productId: ID!) {
    canReviewProduct(productId: $productId)
  }
`;

const REVIEW_SELECTION = `
      id
      rating
      comment
      createdAt
      user { id name }
`;

const CREATE_REVIEW_MUTATION = `
  mutation CreateReview($input: CreateReviewInput!) {
    createReview(input: $input) {${REVIEW_SELECTION}
    }
  }
`;

/** Misma forma que create: inventario lista `updateReview` (Bearer); args no documentados en guías. */
const UPDATE_REVIEW_MUTATION = `
  mutation UpdateReview($input: UpdateReviewInput!) {
    updateReview(input: $input) {${REVIEW_SELECTION}
    }
  }
`;

export type CreateProductReviewInput = {
  productId: string;
  rating: number;
  comment: string;
  /** Asunto opcional: se prueba como `title` y, si el schema lo rechaza, como `subject`. */
  title?: string;
};

export type UpdateProductReviewInput = {
  reviewId: string;
  rating: number;
  comment: string;
  /** Asunto opcional: se prueba como `title` / `subject` ante schema distinto. */
  title?: string;
};

type CreateReviewPayload = Record<string, string | number>;

/**
 * ¿El comprador autenticado puede reseñar este producto? (`canReviewProduct`).
 * Devuelve `null` si la respuesta no es un booleano claro (campo null, schema distinto, etc.).
 * No usar `Boolean(v)`: `null`/`undefined` se convertirían en `false` y bloquearían la UI por error.
 */
export async function fetchCanReviewProduct(productId: string): Promise<boolean | null> {
  const data = await graphqlRequest<
    { canReviewProduct: unknown },
    { productId: string }
  >({
    query: CAN_REVIEW_PRODUCT_QUERY,
    operationName: 'CanReviewProduct',
    variables: { productId },
    withAuth: true,
  });
  const v = data.canReviewProduct;
  if (typeof v === 'boolean') return v;
  if (v && typeof v === 'object') {
    const obj = v as { allowed?: unknown; canReview?: unknown };
    if (typeof obj.allowed === 'boolean') return obj.allowed;
    if (typeof obj.canReview === 'boolean') return obj.canReview;
  }
  return null;
}

async function postCreateReview(payload: CreateReviewPayload): Promise<ProductReviewItem> {
  const data = await graphqlRequest<{ createReview: unknown }, { input: CreateReviewPayload }>({
    query: CREATE_REVIEW_MUTATION,
    operationName: 'CreateReview',
    variables: { input: payload },
    withAuth: true,
  });
  const item = normalizeProductReview(data.createReview);
  if (!item) {
    throw createApiError('UNKNOWN', t('product_modal_review_submit_failed'), { userFacing: true });
  }
  return item;
}

/**
 * Crea una reseña (`createReview` + Bearer).
 * Schema no documentado en guías: se alinea a `productReviews` (`comment`) y se degradan
 * nombres alternativos (`title`↔`subject`, `comment`↔`body`) solo ante GRAPHQL_VALIDATION_FAILED.
 */
export async function createProductReview(
  input: CreateProductReviewInput,
): Promise<ProductReviewItem> {
  const rating = Math.max(1, Math.min(5, Math.round(input.rating)));
  const comment = input.comment.trim();
  const subject = input.title?.trim() || undefined;

  const attempts: CreateReviewPayload[] = [];
  if (subject) {
    attempts.push({ productId: input.productId, rating, comment, title: subject });
    attempts.push({ productId: input.productId, rating, comment, subject });
  }
  attempts.push({ productId: input.productId, rating, comment });
  // Si el input usa `body` en lugar de `comment` (schema distinto al listado).
  if (subject) {
    attempts.push({ productId: input.productId, rating, body: comment, title: subject });
    attempts.push({ productId: input.productId, rating, body: comment, subject });
  }
  attempts.push({ productId: input.productId, rating, body: comment });

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const payload = attempts[i];
    try {
      return await postCreateReview(payload);
    } catch (err) {
      lastErr = err;
      if (!isGraphqlSchemaMismatch(err)) throw err;
      const hasTitle = 'title' in payload;
      const hasSubject = 'subject' in payload;
      const hasComment = 'comment' in payload;
      const hasBody = 'body' in payload;
      // Solo reintentar si el mensaje apunta al campo opcional / cuerpo, o si no hay detalle.
      const mentionsOptional =
        (hasTitle && graphqlMessageMentions(err, 'title')) ||
        (hasSubject && graphqlMessageMentions(err, 'subject')) ||
        (hasComment && graphqlMessageMentions(err, 'comment')) ||
        (hasBody && graphqlMessageMentions(err, 'body')) ||
        !graphqlMessageMentions(err, 'title', 'subject', 'comment', 'body');
      if (!mentionsOptional && i < attempts.length - 1) {
        // Mensaje no relacionado con campos de payload → no seguir adivinando.
        break;
      }
      diag('shop', 'createReview.schemaRetry', {
        attempt: i + 1,
        keys: Object.keys(payload).join(','),
        ...diagErrorFields(err),
      });
    }
  }

  if (lastErr instanceof ApiError) {
    // Evitar basura GraphQL en UI: forzar mensaje i18n user-facing.
    throw createApiError(lastErr.code, t('product_modal_review_submit_failed'), {
      userFacing: true,
      serverCode: lastErr.serverCode,
      httpStatus: lastErr.httpStatus,
      cause: lastErr,
    });
  }
  throw (
    lastErr ??
    createApiError('UNKNOWN', t('product_modal_review_submit_failed'), { userFacing: true })
  );
}

async function postUpdateReview(payload: CreateReviewPayload): Promise<ProductReviewItem> {
  const data = await graphqlRequest<{ updateReview: unknown }, { input: CreateReviewPayload }>({
    query: UPDATE_REVIEW_MUTATION,
    operationName: 'UpdateReview',
    variables: { input: payload },
    withAuth: true,
  });
  const item = normalizeProductReview(data.updateReview);
  if (!item) {
    throw createApiError('UNKNOWN', t('product_modal_review_update_failed'), { userFacing: true });
  }
  return item;
}

/**
 * Edita una reseña propia (`updateReview` + Bearer).
 * Inventario confirma la mutación; input no documentado → best-effort como `createReview`
 * (`id`/`reviewId`, `comment`/`body`, `title`/`subject`).
 */
export async function updateProductReview(
  input: UpdateProductReviewInput,
): Promise<ProductReviewItem> {
  const rating = Math.max(1, Math.min(5, Math.round(input.rating)));
  const comment = input.comment.trim();
  const subject = input.title?.trim() || undefined;
  const reviewId = input.reviewId;

  const attempts: CreateReviewPayload[] = [];
  if (subject) {
    attempts.push({ id: reviewId, rating, comment, title: subject });
    attempts.push({ id: reviewId, rating, comment, subject });
    attempts.push({ reviewId, rating, comment, title: subject });
    attempts.push({ reviewId, rating, comment, subject });
  }
  attempts.push({ id: reviewId, rating, comment });
  attempts.push({ reviewId, rating, comment });
  if (subject) {
    attempts.push({ id: reviewId, rating, body: comment, title: subject });
    attempts.push({ id: reviewId, rating, body: comment, subject });
    attempts.push({ reviewId, rating, body: comment, title: subject });
    attempts.push({ reviewId, rating, body: comment, subject });
  }
  attempts.push({ id: reviewId, rating, body: comment });
  attempts.push({ reviewId, rating, body: comment });

  let lastErr: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const payload = attempts[i];
    try {
      return await postUpdateReview(payload);
    } catch (err) {
      lastErr = err;
      if (!isGraphqlSchemaMismatch(err)) throw err;
      const hasTitle = 'title' in payload;
      const hasSubject = 'subject' in payload;
      const hasComment = 'comment' in payload;
      const hasBody = 'body' in payload;
      const hasId = 'id' in payload;
      const hasReviewId = 'reviewId' in payload;
      const mentionsOptional =
        (hasTitle && graphqlMessageMentions(err, 'title')) ||
        (hasSubject && graphqlMessageMentions(err, 'subject')) ||
        (hasComment && graphqlMessageMentions(err, 'comment')) ||
        (hasBody && graphqlMessageMentions(err, 'body')) ||
        (hasId && graphqlMessageMentions(err, 'id')) ||
        (hasReviewId && graphqlMessageMentions(err, 'reviewId')) ||
        !graphqlMessageMentions(
          err,
          'title',
          'subject',
          'comment',
          'body',
          'id',
          'reviewId',
          'UpdateReviewInput',
        );
      if (!mentionsOptional && i < attempts.length - 1) {
        break;
      }
      diag('shop', 'updateReview.schemaRetry', {
        attempt: i + 1,
        keys: Object.keys(payload).join(','),
        ...diagErrorFields(err),
      });
    }
  }

  if (lastErr instanceof ApiError) {
    throw createApiError(lastErr.code, t('product_modal_review_update_failed'), {
      userFacing: true,
      serverCode: lastErr.serverCode,
      httpStatus: lastErr.httpStatus,
      cause: lastErr,
    });
  }
  throw (
    lastErr ??
    createApiError('UNKNOWN', t('product_modal_review_update_failed'), { userFacing: true })
  );
}

/** Sucursales de recogida por producto (md §4.1). */
export async function fetchProductPickupBranches(productId: string): Promise<PickupBranch[]> {
  const data = await graphqlRequest<
    { productPickupBranches: unknown },
    ProductPickupBranchesVariables
  >({
    query: PRODUCT_PICKUP_BRANCHES_QUERY,
    operationName: 'GetProductPickupBranches',
    variables: { productId },
    withAuth: true,
  });
  const raw = Array.isArray(data.productPickupBranches) ? data.productPickupBranches : [];
  const out: PickupBranch[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const id = asString(r.id);
    const name = asString(r.name);
    if (!id || !name) continue;
    out.push({
      id,
      name,
      address: asString(r.address),
      schedule: asString(r.schedule),
      isDefault: asOptionalBoolFlag(r.isDefault),
      acceptsPayAtPickup: asBoolFlag(r.acceptsPayAtPickup),
      acceptsEfectivo: asBoolFlag(r.acceptsEfectivo),
      acceptsZelle: asBoolFlag(r.acceptsZelle),
      acceptsTransfermovilPayment: asBoolFlag(r.acceptsTransfermovilPayment),
      acceptsLaberintoPayment: asBoolFlag(r.acceptsLaberintoPayment),
    });
  }
  return out;
}

export async function fetchCartReservationJob(id: string): Promise<CartReservationJob> {
  const data = await graphqlRequest<{
    cartReservationJob: CartReservationJob;
  }>({
    query: CART_JOB_QUERY,
    operationName: 'CartReservationJob',
    variables: { id },
    withAuth: true,
  });
  if (!data.cartReservationJob?.id) {
    throw createApiError('UNKNOWN', 'Job de reserva no encontrado');
  }
  return data.cartReservationJob;
}

export async function updateCartItem(input: UpdateCartItemVariables['input']): Promise<{
  cart: CartShop;
  job: CartReservationJob | null;
}> {
  const data = await graphqlRequest<{
    updateCartItem: { cart: unknown; job: CartReservationJob | null };
  }>({
    query: UPDATE_CART_ITEM_MUTATION,
    operationName: 'UpdateCartItem',
    variables: { input },
    withAuth: true,
  });
  return {
    cart: normalizeCartShop(data.updateCartItem?.cart),
    job: data.updateCartItem?.job ?? null,
  };
}

export async function removeFromCart(cartItemId: string): Promise<CartShop> {
  const data = await graphqlRequest<{ removeFromCart: unknown }>({
    query: REMOVE_FROM_CART_MUTATION,
    operationName: 'RemoveFromCart',
    variables: { cartItemId },
    withAuth: true,
  });
  return normalizeCartShop(data.removeFromCart);
}

function optionalString(v: unknown): string | null | undefined {
  if (typeof v === 'string') return v;
  if (v === null) return null;
  return undefined;
}

function firstOptionalString(...vals: unknown[]): string | null | undefined {
  for (const v of vals) {
    const s = optionalString(v);
    if (s !== undefined) return s;
  }
  return undefined;
}

function optionalFiniteNumber(v: unknown): number | undefined {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v.trim()) {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function normalizeBuyerAddress(raw: unknown): BuyerAddress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id);
  if (!id) return null;
  // Prod Prisma/GraphQL → UX. Tolera aliases legados solo en normalización (nunca en query).
  return {
    id,
    label: firstOptionalString(r.name, r.label),
    fullName: firstOptionalString(r.recipient, r.fullName),
    phone: optionalString(r.phone),
    line1: firstOptionalString(r.street, r.line1),
    municipality: firstOptionalString(r.city, r.municipality),
    province: firstOptionalString(r.state, r.province),
    zipCode: optionalString(r.zipCode),
    country: optionalString(r.country),
    latitude: optionalFiniteNumber(r.latitude) ?? null,
    longitude: optionalFiniteNumber(r.longitude) ?? null,
    isDefault: typeof r.isDefault === 'boolean' ? r.isDefault : undefined,
    identityDocumentType: optionalString(r.identityDocumentType),
    identityDocumentNumber: firstOptionalString(r.identityCard, r.identityDocumentNumber),
  };
}

/**
 * Normaliza strings del input hacia prod.
 * Siempre incluye `zipCode`/`country` (`String!`) y `latitude`/`longitude` (`Float!`).
 */
export function toAddressInput(input: AddressInput): AddressInput {
  const zip = input.zipCode?.trim() || DEFAULT_ADDRESS_ZIP_CODE;
  const country = input.country?.trim() || DEFAULT_ADDRESS_COUNTRY;
  const latitude = isValidAddressCoords(input.latitude, input.longitude)
    ? input.latitude
    : DEFAULT_ADDRESS_LATITUDE;
  const longitude = isValidAddressCoords(input.latitude, input.longitude)
    ? input.longitude
    : DEFAULT_ADDRESS_LONGITUDE;
  const out: AddressInput = {
    name: input.name?.trim() ? input.name.trim() : null,
    recipient: input.recipient.trim(),
    phone: input.phone.trim(),
    street: input.street.trim(),
    city: input.city.trim(),
    state: input.state.trim(),
    zipCode: zip,
    country,
    latitude,
    longitude,
    identityDocumentType: input.identityDocumentType,
    identityCard: input.identityCard.replace(/\D/g, ''),
  };
  if (typeof input.isDefault === 'boolean') out.isDefault = input.isDefault;
  return out;
}

export async function fetchMyAddresses(): Promise<BuyerAddress[]> {
  const data = await graphqlRequest<{ myAddresses: unknown }>({
    query: MY_ADDRESSES_QUERY,
    operationName: 'MyAddresses',
    withAuth: true,
  });
  const list = Array.isArray(data.myAddresses) ? data.myAddresses : [];
  const seen = new Set<string>();
  const out: BuyerAddress[] = [];
  for (const raw of list) {
    const addr = normalizeBuyerAddress(raw);
    if (!addr || seen.has(addr.id)) continue;
    seen.add(addr.id);
    out.push(addr);
  }
  return out;
}

export async function createAddress(input: AddressInput): Promise<BuyerAddress> {
  const normalized = toAddressInput(input);
  const data = await graphqlRequest<{ createAddress: unknown }, CreateAddressVariables>({
    query: CREATE_ADDRESS_MUTATION,
    operationName: 'CreateAddress',
    variables: { input: normalized },
    withAuth: true,
  });
  const addr = normalizeBuyerAddress(data.createAddress);
  if (!addr) throw createApiError('UNKNOWN', 'No se pudo crear la dirección', { userFacing: true });
  return addr;
}

export async function updateAddress(payload: UpdateAddressPayload): Promise<BuyerAddress> {
  const { id, ...input } = payload;
  const normalized = toAddressInput(input);
  const data = await graphqlRequest<{ updateAddress: unknown }, UpdateAddressVariables>({
    query: UPDATE_ADDRESS_MUTATION,
    operationName: 'UpdateAddress',
    variables: { id, input: normalized },
    withAuth: true,
  });
  const addr = normalizeBuyerAddress(data.updateAddress);
  if (!addr) throw createApiError('UNKNOWN', 'No se pudo actualizar la dirección', { userFacing: true });
  return addr;
}

export async function deleteAddress(id: string): Promise<boolean> {
  const data = await graphqlRequest<{ deleteAddress: unknown }, DeleteAddressVariables>({
    query: DELETE_ADDRESS_MUTATION,
    operationName: 'DeleteAddress',
    variables: { id },
    withAuth: true,
  });
  return Boolean(data.deleteAddress);
}

export async function setDefaultAddress(id: string): Promise<BuyerAddress> {
  const data = await graphqlRequest<{ setDefaultAddress: unknown }, SetDefaultAddressVariables>({
    query: SET_DEFAULT_ADDRESS_MUTATION,
    operationName: 'SetDefaultAddress',
    variables: { id },
    withAuth: true,
  });
  const addr = normalizeBuyerAddress(data.setDefaultAddress);
  if (!addr) throw createApiError('UNKNOWN', 'No se pudo marcar la dirección por defecto');
  return addr;
}

/**
 * Autocompleta nombre oficial vía FUC (01 §2.4 / 06). Opcional antes de `createAddress`.
 * Pasa por `httpClient` (Bearer + x-dp).
 * Path canónico: `POST /api/fuc/lookup` — un 404 con cuerpo (`not_found`) es FUC inexistente, no bug de ruta.
 */
export async function lookupFuc(carnetIdentidad: string): Promise<FucLookupResponse> {
  const digits = carnetIdentidad.replace(/\D/g, '');
  return apiRequestJson<FucLookupResponse>({
    method: 'POST',
    path: '/api/fuc/lookup',
    body: JSON.stringify({ carnetIdentidad: digits }),
    withAuth: true,
    withDevicePass: true,
  });
}

/** 404 con cuerpo (p. ej. `not_found` / "Not found.") = CI ausente en directorio FUC. */
export function isFucNotFoundError(err: unknown): boolean {
  if (!(err instanceof ApiError)) return false;
  if (err.code === 'NOT_FOUND_EMPTY') return false;
  if (err.httpStatus !== 404) return false;
  const code = (err.serverCode ?? '').toLowerCase();
  if (code === 'not_found') return true;
  return /not\s*found/i.test(err.message);
}

/** Mensaje user-facing para errores de `lookupFuc` (distingue FUC inexistente). */
export function fucLookupUserMessage(err: unknown): string {
  if (isFucNotFoundError(err)) return t('address_fuc_not_found');
  return userErrorMessage(err, 'address_fuc_failed');
}

/** Etiqueta de stock solo desde `stockAvailabilityTier` / `isInStock` del servidor. */
export function stockLabelFromServer(
  tier: StockAvailabilityTier | null | undefined,
  isInStock?: boolean,
): { text: string; color: string } {
  if (tier === 'OUT' || isInStock === false) return { text: t('out_of_stock'), color: '#DC2626' };
  /** Rojo carmelitoso / ladrillo cálido — no ámbar ni tomato. */
  if (tier === 'LOW') return { text: t('low_stock'), color: '#B4533C' };
  if (tier === 'AVAILABLE' || isInStock === true) return { text: t('available'), color: '#16A34A' };
  return { text: t('stock_ask'), color: '#6B7280' };
}

const SUBSCRIBE_TO_STOCK_MUTATION = `
  mutation SubscribeToStock($productId: ID!) {
    subscribeToStock(productId: $productId)
  }
`;

const UNSUBSCRIBE_FROM_STOCK_MUTATION = `
  mutation UnsubscribeToStock($productId: ID!) {
    unsubscribeFromStock(productId: $productId)
  }
`;

const MY_STOCK_SUBSCRIPTIONS_QUERY = `
  query MyStockSubscriptions {
    myStockSubscriptions {
      id
      productId
      product {
        ${CATALOG_PRODUCT_FIELDS}
      }
      createdAt
    }
  }
`;

export async function subscribeToStock(productId: string): Promise<boolean> {
  const data = await graphqlRequest<{ subscribeToStock: unknown }, SubscribeToStockVariables>({
    query: SUBSCRIBE_TO_STOCK_MUTATION,
    operationName: 'SubscribeToStock',
    variables: { productId },
    withAuth: true,
  });
  return Boolean(data.subscribeToStock);
}

export async function unsubscribeFromStock(productId: string): Promise<boolean> {
  const data = await graphqlRequest<{ unsubscribeFromStock: unknown }, UnsubscribeFromStockVariables>({
    query: UNSUBSCRIBE_FROM_STOCK_MUTATION,
    operationName: 'UnsubscribeToStock',
    variables: { productId },
    withAuth: true,
  });
  return Boolean(data.unsubscribeFromStock);
}

export async function fetchMyStockSubscriptions(): Promise<Array<{ id: string; productId: string; product?: CatalogProduct; createdAt?: string }>> {
  const data = await graphqlRequest<{ myStockSubscriptions: Array<Record<string, unknown>> }>({
    query: MY_STOCK_SUBSCRIPTIONS_QUERY,
    operationName: 'MyStockSubscriptions',
    withAuth: true,
  });
  const list = data.myStockSubscriptions;
  if (!Array.isArray(list)) return [];
  return list.map((item) => ({
    id: asString(item.id),
    productId: asString(item.productId),
    product:
      normalizeCatalogProduct((item.product ?? null) as Record<string, unknown> | null) ??
      undefined,
    createdAt: asString(item.createdAt) || undefined,
  }));
}
