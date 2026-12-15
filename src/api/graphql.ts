/**
 * Inventario GraphQL (sección 2.6 de app-oficial-expo/01-inventario-api-rest-graphql.md).
 *
 * Endpoint: `POST /api/graphql` (o `/api/client/{paths[po[9]]}`, ver `resolveGraphqlPath`).
 * La guía NO define los documentos GraphQL (selection sets), solo nombres y variables:
 * aquí solo se catalogan nombres de operación y se tipan las variables citadas.
 */

import type { ClientMeta } from './types';

/* ------------------------------------------------------------------ */
/* A. Mutaciones opacas                                               */
/* ------------------------------------------------------------------ */

/** Índice en `meta.ops[]` de cada mutación opaca. */
export const OPAQUE_OPERATION_INDEX = {
  login: 0,
  register: 1,
  addToCart: 2,
  createOrder: 3,
} as const;

export type OpaqueOperationKind = keyof typeof OPAQUE_OPERATION_INDEX;

/**
 * Nombres canónicos documentados en la guía (solo referencia).
 * NO usarlos directamente: el nombre real se resuelve con `resolveOpaqueOperation(meta, kind)`.
 */
export const OPAQUE_CANONICAL_NAMES = {
  login: 'x9f2a',
  register: 'x9f2b',
  addToCart: 'x3c8d',
  createOrder: 'x3c8e',
} as const satisfies Record<OpaqueOperationKind, string>;

/** Clave de cifrado `w0.` por mutación opaca. */
export const OPAQUE_ENCRYPTION_KEY_SOURCE = {
  /** `svgCaptchaId` (o `m:<email>` en dev). */
  login: 'svgCaptchaId',
  register: 'svgCaptchaId',
  /** `humanPass` (cabecera x-cs). */
  addToCart: 'x-cs',
  createOrder: 'x-cs',
} as const satisfies Record<OpaqueOperationKind, 'svgCaptchaId' | 'x-cs'>;

/** Resuelve el nombre real de la mutación opaca desde `meta.ops[]`. */
export function resolveOpaqueOperation(meta: ClientMeta, kind: OpaqueOperationKind): string {
  const idx = OPAQUE_OPERATION_INDEX[kind];
  const name = meta.ops[idx];
  if (typeof name !== 'string' || name.length === 0) {
    throw new Error(`meta.ops[${idx}] (${kind}) no disponible`);
  }
  return name;
}

/* ------------------------------------------------------------------ */
/* B y C. Catálogo de operaciones con nombre canónico                 */
/* ------------------------------------------------------------------ */

export type GraphqlOperationType = 'query' | 'mutation';
export type GraphqlAuth = 'public' | 'bearer' | 'bearerOptional';

export interface GraphqlOperationDef {
  type: GraphqlOperationType;
  auth: GraphqlAuth;
  /** Sección de la guía: B = catálogo/vitrina, C = usuario/carrito/pedidos/etc. */
  group:
    | 'catalog'
    | 'user'
    | 'cart'
    | 'address'
    | 'order'
    | 'notification'
    | 'wishlist'
    | 'review'
    | 'message'
    | 'dispatcher'
    | 'subscription';
  /** `true` si con `PUBLIC_SHOP_ENABLED=true` no exige Bearer (catálogo). */
  publicWhenShopEnabled?: boolean;
}

export const GRAPHQL_OPERATIONS = {
  /* ---- B. Catálogo y vitrina ---- */
  shopPageBootstrap: { type: 'query', auth: 'bearer', group: 'catalog', publicWhenShopEnabled: true },
  products: { type: 'query', auth: 'bearer', group: 'catalog', publicWhenShopEnabled: true },
  product: { type: 'query', auth: 'bearer', group: 'catalog', publicWhenShopEnabled: true },
  productPickupBranches: { type: 'query', auth: 'bearerOptional', group: 'catalog' },
  userProductDailyUsage: { type: 'query', auth: 'bearer', group: 'catalog' },
  categories: { type: 'query', auth: 'public', group: 'catalog' },
  unitOfMeasures: { type: 'query', auth: 'public', group: 'catalog' },

  /* ---- C. Usuario ---- */
  me: { type: 'query', auth: 'bearer', group: 'user' },
  updateProfile: { type: 'mutation', auth: 'bearer', group: 'user' },
  changePassword: { type: 'mutation', auth: 'bearer', group: 'user' },
  setBuyerIdentityCard: { type: 'mutation', auth: 'bearer', group: 'user' },
  verifyEmail: { type: 'mutation', auth: 'bearerOptional', group: 'user' },
  resendVerificationEmail: { type: 'mutation', auth: 'bearer', group: 'user' },
  verificationEmailStatus: { type: 'query', auth: 'bearer', group: 'user' },
  logout: { type: 'mutation', auth: 'bearerOptional', group: 'user' },

  /* ---- C. Carrito ---- */
  myCart: { type: 'query', auth: 'bearer', group: 'cart' },
  myCartShop: { type: 'query', auth: 'bearer', group: 'cart' },
  myCartItemCount: { type: 'query', auth: 'bearer', group: 'cart' },
  cartReservationJob: { type: 'query', auth: 'bearer', group: 'cart' },
  updateCartItem: { type: 'mutation', auth: 'bearer', group: 'cart' },
  removeFromCart: { type: 'mutation', auth: 'bearer', group: 'cart' },
  clearCart: { type: 'mutation', auth: 'bearer', group: 'cart' },

  /* ---- C. Direcciones ---- */
  myAddresses: { type: 'query', auth: 'bearer', group: 'address' },
  address: { type: 'query', auth: 'bearer', group: 'address' },
  createAddress: { type: 'mutation', auth: 'bearer', group: 'address' },
  updateAddress: { type: 'mutation', auth: 'bearer', group: 'address' },
  deleteAddress: { type: 'mutation', auth: 'bearer', group: 'address' },
  setDefaultAddress: { type: 'mutation', auth: 'bearer', group: 'address' },

  /* ---- C. Pedidos ---- */
  myOrders: { type: 'query', auth: 'bearer', group: 'order' },
  order: { type: 'query', auth: 'bearer', group: 'order' },
  orderByNumber: { type: 'query', auth: 'bearer', group: 'order' },
  cancelOrder: { type: 'mutation', auth: 'bearer', group: 'order' },
  pollTransfermovilOrderStatus: { type: 'mutation', auth: 'bearer', group: 'order' },
  recoverTransfermovilCancelledPaidOrder: { type: 'mutation', auth: 'bearer', group: 'order' },
  fulfillTransfermovilAwaitingStockReservation: { type: 'mutation', auth: 'bearer', group: 'order' },
  requestOrderRefund: { type: 'mutation', auth: 'bearer', group: 'order' },
  orderRefundEligibility: { type: 'query', auth: 'bearer', group: 'order' },

  /* ---- C. Notificaciones (bandeja persistente) ---- */
  myNotifications: { type: 'query', auth: 'bearer', group: 'notification' },
  unreadNotificationsCount: { type: 'query', auth: 'bearer', group: 'notification' },
  markNotificationAsRead: { type: 'mutation', auth: 'bearer', group: 'notification' },
  markAllNotificationsAsRead: { type: 'mutation', auth: 'bearer', group: 'notification' },
  deleteNotification: { type: 'mutation', auth: 'bearer', group: 'notification' },

  /* ---- C. Wishlist ---- */
  myWishlist: { type: 'query', auth: 'bearer', group: 'wishlist' },
  addToWishlist: { type: 'mutation', auth: 'bearer', group: 'wishlist' },
  removeFromWishlist: { type: 'mutation', auth: 'bearer', group: 'wishlist' },
  clearWishlist: { type: 'mutation', auth: 'bearer', group: 'wishlist' },

  /* ---- C. Reseñas ---- */
  productReviews: { type: 'query', auth: 'public', group: 'review' },
  canReviewProduct: { type: 'query', auth: 'bearer', group: 'review' },
  createReview: { type: 'mutation', auth: 'bearer', group: 'review' },
  updateReview: { type: 'mutation', auth: 'bearer', group: 'review' },
  deleteReview: { type: 'mutation', auth: 'bearer', group: 'review' },

  /* ---- C. Mensajería ---- */
  myConversations: { type: 'query', auth: 'bearer', group: 'message' },
  messages: { type: 'query', auth: 'bearer', group: 'message' },
  unreadMessagesCount: { type: 'query', auth: 'bearer', group: 'message' },
  sendMessage: { type: 'mutation', auth: 'bearer', group: 'message' },
  markMessageAsRead: { type: 'mutation', auth: 'bearer', group: 'message' },
  deleteMessage: { type: 'mutation', auth: 'bearer', group: 'message' },

  /* ---- C. Despachador ---- */
  pickupOrders: { type: 'query', auth: 'bearer', group: 'dispatcher' },
  markOrderFulfilled: { type: 'mutation', auth: 'bearer', group: 'dispatcher' },

  /* ---- C. Suscripciones ---- */
  subscribeToStockUpdates: { type: 'mutation', auth: 'bearer', group: 'subscription' },
  unsubscribeFromStockUpdates: { type: 'mutation', auth: 'bearer', group: 'subscription' },
  subscribeToStock: { type: 'mutation', auth: 'bearer', group: 'subscription' },
  unsubscribeFromStock: { type: 'mutation', auth: 'bearer', group: 'subscription' },
  myStockSubscriptions: { type: 'query', auth: 'bearer', group: 'subscription' },
} as const satisfies Record<string, GraphqlOperationDef>;

export type GraphqlOperationName = keyof typeof GRAPHQL_OPERATIONS;

/** Operaciones con nombre canónico (sin las 4 mutaciones opacas). */
export const GRAPHQL_OPERATION_COUNT = Object.keys(GRAPHQL_OPERATIONS).length;
/** Total incluyendo las 4 mutaciones opacas (login, register, addToCart, createOrder). */
export const GRAPHQL_TOTAL_OPERATION_COUNT =
  GRAPHQL_OPERATION_COUNT + Object.keys(OPAQUE_OPERATION_INDEX).length;

/* ------------------------------------------------------------------ */
/* Variables principales (tabla 2.6)                                  */
/* ------------------------------------------------------------------ */

export interface ShopPageBootstrapVariables {
  category?: string;
  categories?: string[];
  search?: string;
  sellerId?: string;
  brands?: string[];
  /** Enteros (schema `[Int]`); floats se redondean al enviar. */
  ratings?: number[];
  featuredLimit?: number;
}

export interface ProductsVariables {
  categories?: string[];
  minPrice?: number;
  maxPrice?: number;
  search?: string;
  sortBy?: string;
  sellerId?: string;
  /** Máximo 48. */
  limit?: number;
  /** Máximo 10000. */
  offset?: number;
  brands?: string[];
  /** Enteros (schema `[Int]`); floats se redondean al enviar. */
  ratings?: number[];
}

export const PRODUCTS_MAX_LIMIT = 48;
export const PRODUCTS_MAX_OFFSET = 10000;

export interface ProductVariables {
  id: string;
}

export interface ProductPickupBranchesVariables {
  productId: string;
}

export interface UserProductDailyUsageVariables {
  productId: string;
}

export interface CategoriesVariables {
  all?: boolean;
}

export interface UpdateProfileVariables {
  name?: string;
  avatar?: string;
}

export interface ChangePasswordVariables {
  currentPassword: string;
  newPassword: string;
}

export interface VerifyEmailVariables {
  token: string;
}

export interface CartReservationJobVariables {
  id: string;
}

export interface UpdateCartItemVariables {
  input: { cartItemId: string; quantity: number };
}

export interface RemoveFromCartVariables {
  cartItemId: string;
}

export interface AddressVariables {
  id: string;
}

/**
 * Input GraphQL de dirección en prod (`AddressInput`, no Create/UpdateAddressInput).
 * Campos = Prisma/GraphQL reales (04 §Address): no hay fullName/line1/municipality/province/label
 * ni identityDocumentNumber. UI mapea etiqueta→name, nombre→recipient, calle→street, etc.
 * 01 §2.6 — carnet cubano + ID_CARD.
 */
export type AddressInput = {
  /** Etiqueta opcional (UI “etiqueta”). */
  name?: string | null;
  /** Nombre del destinatario (como en el carnet / FUC). */
  recipient: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  /**
   * Obligatorios en prod (`String!`). C20: UI no pide zip; cliente envía default Cuba.
   * @see DEFAULT_ADDRESS_ZIP_CODE / DEFAULT_ADDRESS_COUNTRY
   */
  zipCode: string;
  country: string;
  /**
   * Obligatorios en prod (`Float!`). CRUD buyer no pide mapa; cliente envía defaults Cuba
   * o coords ya guardadas al editar.
   * @see DEFAULT_ADDRESS_LATITUDE / DEFAULT_ADDRESS_LONGITUDE
   */
  latitude: number;
  longitude: number;
  identityDocumentType: 'ID_CARD';
  identityCard: string;
  isDefault?: boolean;
};

/** @deprecated Usar `AddressInput` (nombre del schema prod). */
export type CreateAddressInput = AddressInput;

export interface CreateAddressVariables {
  input: AddressInput;
}

/** `updateAddress(id: ID!, input: AddressInput!)` — el id va fuera del input. */
export interface UpdateAddressVariables {
  id: string;
  input: AddressInput;
}

/** Payload de conveniencia en cliente: id + campos de AddressInput. */
export type UpdateAddressPayload = { id: string } & AddressInput;

export interface DeleteAddressVariables {
  id: string;
}

export interface SetDefaultAddressVariables {
  id: string;
}

export interface MyOrdersVariables {
  status?: string;
  limit?: number;
  offset?: number;
}

export interface OrderVariables {
  id: string;
}

export interface OrderByNumberVariables {
  orderNumber: string;
}

export interface CancelOrderVariables {
  id: string;
  reason: string;
}

export interface OrderIdVariables {
  orderId: string;
}

export interface RequestOrderRefundVariables {
  orderId: string;
  reason?: string;
}

export interface MyNotificationsVariables {
  unreadOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface ProductReviewsVariables {
  productId: string;
  limit?: number;
  offset?: number;
}

export interface MessagesVariables {
  userId: string;
  limit?: number;
  offset?: number;
}

export interface MarkOrderFulfilledVariables {
  orderId: string;
  pickupPin?: string;
}

// Subscription variables

export interface SubscribeToStockVariables {
  productId: string;
}

export interface UnsubscribeFromStockVariables {
  productId: string;
}

/* ------------------------------------------------------------------ */
/* Petición GraphQL genérica                                          */
/* ------------------------------------------------------------------ */

export interface GraphqlRequestBody<V = Record<string, unknown>> {
  operationName?: string;
  query: string;
  variables?: V;
}

export interface GraphqlErrorExtensions {
  code?: string;
  captchaHint?: 'wrong' | 'regenerate';
  banReason?: string;
  permanent?: boolean;
  expiresAt?: string;
  [key: string]: unknown;
}

export interface GraphqlErrorItem {
  message: string;
  path?: Array<string | number>;
  extensions?: GraphqlErrorExtensions;
}

export interface GraphqlResponse<T = unknown> {
  data?: T | null;
  errors?: GraphqlErrorItem[];
}
