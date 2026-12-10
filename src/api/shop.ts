/**
 * Catálogo, carrito y direcciones (01 §2.6 / 04 §5.9).
 * Todas las operaciones pasan por `graphqlRequest` → `httpClient` (UA, Sec-Fetch, x-dp, PoP).
 */

import type {
  CreateAddressInput,
  CreateAddressVariables,
  DeleteAddressVariables,
  ProductsVariables,
  SetDefaultAddressVariables,
  ShopPageBootstrapVariables,
  UpdateAddressInput,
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
  Product,
  ShopPageBootstrap,
  StockAvailabilityTier,
} from './types';
import { ApiError, createApiError } from './errors';
import { t, userErrorMessage } from '../i18n';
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
  description?: string;
  categoryName?: string;
  brand?: string;
  rating?: number;
  reviewCount?: number;
  unitOfMeasure?: string;
};

export type ShopCategory = {
  id: string;
  name: string;
  slug: string;
  productCount?: number;
};

export type CartShopProduct = {
  id: string;
  code?: string;
  title: string;
  price: number;
  images: string[];
  stockAvailabilityTier?: StockAvailabilityTier | null;
  isInStock?: boolean;
  deliveryOptions?: CatalogDeliveryOption[];
};

export type CartShopItem = {
  id: string;
  quantity: number;
  product: CartShopProduct;
};

export type CartShop = {
  id?: string;
  items: CartShopItem[];
  /** Suma de cantidades; derivado en cliente (el schema `Cart` no expone `itemCount`). */
  itemCount: number;
  /**
   * TTL de reserva si el payload lo trae (p.ej. seed opaco). El schema GraphQL `Cart`
   * de prod no expone `expiresAt` — no pedirlo en selection set.
   */
  expiresAt?: string | null;
  /** Total si viene en payload; si no, la UI suma `price * quantity`. */
  total?: number | null;
};

export type BuyerAddress = {
  id: string;
  label?: string | null;
  fullName?: string | null;
  phone?: string | null;
  line1?: string | null;
  municipality?: string | null;
  province?: string | null;
  isDefault?: boolean;
  identityDocumentType?: string | null;
  identityDocumentNumber?: string | null;
};

export type { CreateAddressInput, UpdateAddressInput };

/* ------------------------------------------------------------------ */
/* Queries                                                            */
/* ------------------------------------------------------------------ */

/** Selection set alineado a 04 §5.9 (+ `description` para el modal). */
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
  description
`;

const SHOP_BOOTSTRAP_QUERY = `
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
      featuredProducts { ${CATALOG_PRODUCT_FIELDS} }
      productPriceBounds { min max }
    }
  }
`;

const PRODUCTS_QUERY = `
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
      products { ${CATALOG_PRODUCT_FIELDS} }
      total
      page
      totalPages
      hasNextPage
    }
  }
`;

const PRODUCT_QUERY = `
  query ShopProduct($id: ID!) {
    product(id: $id) { ${CATALOG_PRODUCT_FIELDS} }
  }
`;

/**
 * Producto embebido en línea de carrito.
 * No pedir `code`: en prod hay productos con `code: null` y el schema lo declara
 * non-null → GraphQL aborta toda la query (`Cannot return null for non-nullable field Product.code`).
 * Catálogo (`CATALOG_PRODUCT_FIELDS`) sí pide `code` (listados suelen tenerlo).
 */
const CART_ITEM_PRODUCT = `
  id
  title
  price
  images
  stockAvailabilityTier
  isInStock
  deliveryOptions
`;

/**
 * Selection set de `Cart` / `myCartShop` (buyer).
 * Prod rechaza campos no presentes en el schema (validation 400):
 * - `itemCount` — no existe; count = sum(items.quantity) en cliente
 * - `expiresAt` — no existe; countdown UI solo si viene en payload legado/seed
 * - `total` — no documentado en Cart buyer; UI suma price*qty si falta
 * Pedir solo `id` + `items` (+ producto de línea) para no romper campo a campo.
 */
const CART_SHOP_FIELDS = `
  id
  items {
    id
    quantity
    product { ${CART_ITEM_PRODUCT} }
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

/** Selection set de lectura (el carnet solo viaja en el input de create/update). */
const ADDRESS_FIELDS = `
  id
  label
  fullName
  phone
  line1
  municipality
  province
  isDefault
`;

const MY_ADDRESSES_QUERY = `
  query MyAddresses {
    myAddresses { ${ADDRESS_FIELDS} }
  }
`;

const CREATE_ADDRESS_MUTATION = `
  mutation CreateAddress($input: CreateAddressInput!) {
    createAddress(input: $input) { ${ADDRESS_FIELDS} }
  }
`;

const UPDATE_ADDRESS_MUTATION = `
  mutation UpdateAddress($input: UpdateAddressInput!) {
    updateAddress(input: $input) { ${ADDRESS_FIELDS} }
  }
`;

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
    if (x === 'PICKUP' || x === 'DELIVERY') out.push(x);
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
    deliveryOptions: asDeliveryOptions(r.deliveryOptions),
    description: asString(r.description) || undefined,
    categoryName,
    brand: asString(r.brand) || undefined,
    rating: asNullableNumber(r.rating) ?? undefined,
    reviewCount: asNullableNumber(r.reviewCount) ?? undefined,
    unitOfMeasure: asString(r.unitOfMeasure) || undefined,
  };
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
  };
}

function rawCartItemsArray(r: Record<string, unknown>): unknown[] {
  if (Array.isArray(r.items)) return r.items;
  if (Array.isArray(r.cartItems)) return r.cartItems;
  if (Array.isArray(r.lines)) return r.lines;
  return [];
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
    return {
      id: nested.id,
      code,
      title,
      price: nested.price,
      images: nested.images,
      stockAvailabilityTier: nested.stockAvailabilityTier,
      isInStock: nested.isInStock,
      deliveryOptions: nested.deliveryOptions,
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
    items.push({
      id,
      quantity: Math.max(1, Math.floor(asLooseNumber(row.quantity, 1))),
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
  return {
    id: asString(r.id) || undefined,
    items,
    itemCount,
    expiresAt: typeof r.expiresAt === 'string' ? r.expiresAt : r.expiresAt === null ? null : undefined,
    total: asNullableNumber(r.total),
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
    const data = await graphqlRequest<
      { shopPageBootstrap: ShopPageBootstrap },
      ShopPageBootstrapVariables
    >({
      query: SHOP_BOOTSTRAP_QUERY,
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
    diag('shop', 'bootstrap OK', {
      op: 'ShopPageBootstrap',
      hadDp,
      categories: categories.length,
      featured: featured.length,
    });
    return {
      categories,
      featuredProducts: featured,
      productPriceBounds: {
        min: asNumber(boot?.productPriceBounds?.min),
        max: asNumber(boot?.productPriceBounds?.max),
      },
    };
  } catch (err) {
    await logShopCatalogFail('ShopPageBootstrap', hadDp, err);
    throw err;
  }
}

export async function fetchProducts(
  vars: ProductsVariables = {},
): Promise<{ products: CatalogProduct[]; total: number; page: number; totalPages: number; hasNextPage: boolean }> {
  const hadDp = Boolean(await secureStorage.getDevicePass());
  diag('shop', 'products start', { op: 'ShopProducts', hadDp });
  try {
    const data = await graphqlRequest<{ products: PaginatedProducts }, ProductsVariables>({
      query: PRODUCTS_QUERY,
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
    diag('shop', 'products OK', {
      op: 'ShopProducts',
      hadDp,
      count: products.length,
      total: asNumber(page?.total, products.length),
    });
    return {
      products,
      total: asNumber(page?.total, products.length),
      page: asNumber(page?.page, 1),
      totalPages: asNumber(page?.totalPages, 1),
      hasNextPage: Boolean(page?.hasNextPage),
    };
  } catch (err) {
    await logShopCatalogFail('ShopProducts', hadDp, err);
    throw err;
  }
}

export async function fetchProduct(id: string): Promise<CatalogProduct> {
  const data = await graphqlRequest<{ product: Product | null }>({
    query: PRODUCT_QUERY,
    operationName: 'ShopProduct',
    variables: { id },
    withAuth: true,
  });
  const product = normalizeCatalogProduct(data.product);
  if (!product) throw createApiError('UNKNOWN', 'Producto no encontrado');
  return product;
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

function normalizeBuyerAddress(raw: unknown): BuyerAddress | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = asString(r.id);
  if (!id) return null;
  return {
    id,
    label: typeof r.label === 'string' ? r.label : r.label === null ? null : undefined,
    fullName: typeof r.fullName === 'string' ? r.fullName : r.fullName === null ? null : undefined,
    phone: typeof r.phone === 'string' ? r.phone : r.phone === null ? null : undefined,
    line1: typeof r.line1 === 'string' ? r.line1 : r.line1 === null ? null : undefined,
    municipality:
      typeof r.municipality === 'string' ? r.municipality : r.municipality === null ? null : undefined,
    province: typeof r.province === 'string' ? r.province : r.province === null ? null : undefined,
    isDefault: typeof r.isDefault === 'boolean' ? r.isDefault : undefined,
    identityDocumentType:
      typeof r.identityDocumentType === 'string'
        ? r.identityDocumentType
        : r.identityDocumentType === null
          ? null
          : undefined,
    identityDocumentNumber:
      typeof r.identityDocumentNumber === 'string'
        ? r.identityDocumentNumber
        : r.identityDocumentNumber === null
          ? null
          : undefined,
  };
}

export async function fetchMyAddresses(): Promise<BuyerAddress[]> {
  const data = await graphqlRequest<{ myAddresses: unknown }>({
    query: MY_ADDRESSES_QUERY,
    operationName: 'MyAddresses',
    withAuth: true,
  });
  const list = Array.isArray(data.myAddresses) ? data.myAddresses : [];
  return list.map(normalizeBuyerAddress).filter((a): a is BuyerAddress => a !== null);
}

export async function createAddress(input: CreateAddressInput): Promise<BuyerAddress> {
  const data = await graphqlRequest<{ createAddress: unknown }, CreateAddressVariables>({
    query: CREATE_ADDRESS_MUTATION,
    operationName: 'CreateAddress',
    variables: { input },
    withAuth: true,
  });
  const addr = normalizeBuyerAddress(data.createAddress);
  if (!addr) throw createApiError('UNKNOWN', 'No se pudo crear la dirección');
  return addr;
}

export async function updateAddress(input: UpdateAddressInput): Promise<BuyerAddress> {
  const data = await graphqlRequest<{ updateAddress: unknown }, UpdateAddressVariables>({
    query: UPDATE_ADDRESS_MUTATION,
    operationName: 'UpdateAddress',
    variables: { input },
    withAuth: true,
  });
  const addr = normalizeBuyerAddress(data.updateAddress);
  if (!addr) throw createApiError('UNKNOWN', 'No se pudo actualizar la dirección');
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

/** Etiqueta de stock solo desde `stockAvailabilityTier` / `isInStock` del servidor. */
export function stockLabelFromServer(
  tier: StockAvailabilityTier | null | undefined,
  isInStock?: boolean,
): { text: string; color: string } {
  if (tier === 'OUT' || isInStock === false) return { text: t('out_of_stock'), color: '#DC2626' };
  if (tier === 'LOW') return { text: t('low_stock'), color: '#D97706' };
  if (tier === 'AVAILABLE' || isInStock === true) return { text: t('available'), color: '#16A34A' };
  return { text: t('stock_ask'), color: '#6B7280' };
}
