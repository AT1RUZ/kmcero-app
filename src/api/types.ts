/**
 * Tipos mínimos de petición/respuesta, limitados a los campos citados en
 * app-oficial-expo/01-inventario-api-rest-graphql.md. Donde la guía usa "..."
 * se deja un índice abierto (`[key: string]: unknown`) en lugar de inventar campos.
 */

/* ------------------------------------------------------------------ */
/* Meta (2.2)                                                         */
/* ------------------------------------------------------------------ */

/** Respuesta cruda de GET /api/client/meta (cifrada con w0.). */
export interface ClientMetaEnvelope {
  p: string;
}

/** Contenido descifrado de `meta` (2.2), normalizado por `decodeMetaPayload` (metaStore.ts). */
export interface ClientMeta {
  v: string;
  /** Expiración (epoch ms). */
  exp: number;
  /** Nombres opacos de operaciones GraphQL: [login, register, addToCart, createOrder]. */
  ops: string[];
  /** Slugs de rutas `/api/client/<slug>`. */
  paths: string[];
  /** Permutación: po[i] = índice en `paths` para el tipo lógico i (CLIENT_PATH_KINDS). */
  po: number[];
  /** Nombres de claves JSON renombradas (ATTEST_KEY_KINDS). */
  keys: string[];
  sk: string[];
  wk: string;
  wv: string;
}

/* ------------------------------------------------------------------ */
/* Attest (2.2)                                                       */
/* ------------------------------------------------------------------ */

/** GET attest. Las claves reales pueden venir renombradas por meta.keys[3] (nonce). */
export interface AttestChallengeLegacy {
  [nonceKey: string]: string | number | undefined;
  purpose?: 'legacy-app-hmac';
  expiresIn?: number;
}

export interface AttestChallengeEnrollment {
  [nonceKey: string]: string | number | string[] | undefined;
  purpose?: 'installation-enrollment';
  expiresIn?: number;
  algorithms?: string[];
  hmacKids?: string[];
  attestationPolicy?: string;
}

export type AttestChallenge = AttestChallengeLegacy | AttestChallengeEnrollment;

/** POST attest, respuesta app-key (las claves `dp` pueden venir renombradas por meta.keys[4]). */
export interface AttestAppKeyExtras {
  installationId: string;
  keyId: string;
  buildId: string;
  jkt: string;
  assurance: string;
}

export interface InstallationRotateRequest {
  publicKeySpki: string;
  jkt: string;
  newKeySignature: string;
}

export interface InstallationRotateResponse {
  dp: string;
  keyId: string;
  jkt: string;
}

/* ------------------------------------------------------------------ */
/* Captcha / human-pass / purchase-intent / sync (2.2)                */
/* ------------------------------------------------------------------ */

export type CaptchaPurpose = 'login' | (string & {});

export interface CaptchaResponse {
  captchaId: string;
  svg: string;
  /** Solo en entornos no productivos. */
  devAnswer?: string;
}

export interface HumanPassRenewRequest {
  svgCaptchaId?: string;
  svgCaptchaAnswer?: string;
  /**
   * PROPUESTA 05 §7.3: renovación silenciosa con PoP t=4 + riskScore limpio.
   * El backend actual ignora/ rechaza esto → el cliente cae al captcha SVG.
   */
  silent?: boolean;
}

export interface HumanPassRenewResponse {
  humanPass: string;
}

/** Cuerpo en claro de purchase-intent (se envía cifrado: `{ p: "w0..." }`). */
export interface PurchaseIntentRequest {
  productId: string;
  quantity: number;
}

export interface PurchaseIntentResponse {
  needed: boolean;
  pi: string | null;
  expiresInSec?: number;
}

/** Challenge ALTCHA (formato plano; el cliente debe soportar también `{ parameters, signature }`). */
export interface AltchaChallengeFlat {
  algorithm: string;
  challenge: string;
  maxnumber: number;
  salt: string;
  signature: string;
}

export interface AltchaChallengeParameters {
  parameters: Record<string, unknown>;
  signature: string;
}

export type AltchaChallenge = AltchaChallengeFlat | AltchaChallengeParameters;

/** Respuesta `{ p: "w0..." }` de endpoints cifrados con x-cs. */
export interface EncryptedEnvelope {
  p: string;
}

/* ------------------------------------------------------------------ */
/* Pay (checkout Transfermóvil + QR) (2.2)                            */
/* ------------------------------------------------------------------ */

export interface ClientPayRequest {
  phone: string;
  /** Token `cx` obtenido de `sync`. */
  cx: string;
  metadata: {
    shippingAddressId: string;
    /** Debe ser un STRING JSON (ver `ItemDeliveryMethod[]`). */
    itemDeliveryMethods: string;
  };
  resumeOrderNumber: string | null;
}

/** Enum de entrega en createOrder/pay (md): `SHIPPING` | `PICKUP`. Catálogo usa `DELIVERY`. */
export type DeliveryMethod = 'PICKUP' | 'SHIPPING' | (string & {});

export interface ItemDeliveryMethod {
  productId: string;
  deliveryMethod: DeliveryMethod;
  branchId?: string;
}

export interface ClientPayResponse {
  success: boolean;
  orderId: string;
  orderNumber: string;
  externalId: string;
  amount: number;
  /** String JSON con { id_transaccion, importe, moneda, numero_proveedor, version }. */
  qrCode: string;
  /** Texto/payload para abrir Transfermóvil (si el servidor lo incluye). */
  paymentPayload?: string;
  redirectUrl: string;
  resumed: boolean;
  needsTmRegister?: boolean;
}

/** Error 503 de client/pay (cifrado con x-cs). */
export interface ClientPayRetryableError {
  error: string;
  orderNumber: string;
  orderId: string;
  needsTmRegister: true;
  payAttempts: number;
}

/* ------------------------------------------------------------------ */
/* Auth (2.3 y 2.6)                                                   */
/* ------------------------------------------------------------------ */

export type UserRole = 'BUYER' | 'SELLER' | 'ADMIN' | 'DISPATCHER' | 'COMERCIAL' | (string & {});

/** Usuario (`me`). La guía lista campos con "..." al final. */
export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  emailVerified: boolean;
  isOAuthOnly: boolean;
  isActive: boolean;
  /** CI cubano 11 dígitos; requerido por gate buyer (P5.2). */
  identityCard?: string | null;
  avatar?: string | null;
  [key: string]: unknown;
}

/** Respuesta de login / registro / auth/google. */
export interface AuthResponse {
  token: string;
  humanPass: string;
  user: User;
  /**
   * PROPUESTA 05 §7.2: refresh rotativo. El backend actual no lo emite;
   * si aparece, el cliente lo guarda y puede renovar JWT sin captcha.
   */
  refreshToken?: string;
}

/** Respuesta tipada de `POST /api/auth/refresh` (PROPUESTA). */
export interface AuthRefreshResponse {
  token: string;
  refreshToken?: string;
  tokenId?: string;
  humanPass?: string;
}

/** Payload en claro de x9f2a (Login). */
export interface LoginPayload {
  email: string;
  password: string;
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
  mobile: true;
  /** Solo despachador en dev. */
  kmDevLogin?: unknown;
}

/** Payload en claro de x9f2b (Registro). */
export interface RegisterPayload {
  email: string;
  password: string;
  name: string;
  role: 'BUYER' | 'SELLER';
  /** CI cubano 11 dígitos (`User.identityCard` / `setBuyerIdentityCard`). */
  identityCard: string;
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
  mobile: true;
}

export interface SessionRequest {
  token: string;
}

export interface OkResponse {
  ok: true;
}

export interface GoogleAuthRequest {
  credential?: string;
  access_token?: string;
  mode?: 'login' | 'register';
}

export interface ForgotPasswordRequest {
  email: string;
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
  mobile: true;
}

export interface ForgotPasswordResponse {
  ok: true;
  message: string;
}

export interface ResetPasswordRequest {
  token: string;
  newPassword: string;
}

export interface BanStatusResponse {
  ok: true;
  banned: boolean;
  reason?: string;
  permanent?: boolean;
  expiresAt?: string;
  /** Email de la cuenta (si hay JWT / notice de ban). */
  email?: string;
  /**
   * Siempre presente (ban o no): `adminEmail`, `telegramUrl`, `siteName`.
   * Tipado flexible: parsear con `parseBanContact`.
   */
  contact: Record<string, unknown>;
}

/** Body de POST /api/contact (formulario SMTP al admin). */
export interface ContactMessageRequest {
  email: string;
  name?: string;
  message: string;
  svgCaptchaId: string;
  svgCaptchaAnswer: string;
}

export interface ContactMessageResponse {
  ok: true;
}

export interface AccessBlockStatusResponse {
  blocked: boolean;
  notice: unknown;
  contact: { telegramUrl: string; siteName: string };
}

export interface RegistrationStatusResponse {
  ok: true;
  registrationEnabled: boolean;
}

/** Respuesta típica de `verificationEmailStatus` (campos flexibles). */
export interface VerificationEmailStatus {
  verified: boolean;
  email?: string | null;
  canResend?: boolean;
  nextResendAt?: string | null;
}

/* ------------------------------------------------------------------ */
/* Pagos, imágenes, anuncios, FUC, despachador (2.4)                  */
/* ------------------------------------------------------------------ */

/**
 * Estado local TM (poll status / pay-session).
 * Campos opcionales: el API no siempre los envía todos.
 */
export interface TransfermovilLocalStatus {
  orderId?: string;
  orderNumber?: string;
  paymentStatus?: string;
  orderStatus?: string;
  paidAt?: string | null;
  total?: number;
  expired?: boolean;
  externalPickup?: boolean;
}

/** `GET /api/transfermovil/status` — campos flexibles para poll robusto. */
export interface TransfermovilStatusResponse {
  externalId?: string;
  local?: TransfermovilLocalStatus | null;
}

/** `GET /api/transfermovil/pay-session`. */
export interface TransfermovilPaySessionResponse {
  orderId: string;
  orderNumber: string;
  externalId?: string;
  amount: number;
  qrCode?: string;
  paymentPayload?: string;
  paymentStatus?: string;
  orderStatus?: string;
  expiresAt?: string | null;
  paid?: boolean;
  expired?: boolean;
}

export interface LaberintoCheckoutRequest {
  metadata: { shippingAddressId: string; itemDeliveryMethods: unknown };
}

export interface LaberintoCheckoutResponse {
  pendingId: string;
  paymentUrl: string;
  code: string;
  orderId: string;
}

export interface CheckoutRequest {
  paymentMethod: string;
  metadata: { shippingAddressId: string; itemDeliveryMethods: unknown };
}

export interface CheckoutResponse {
  sessionId: string;
  url: string;
}

export type UploadContext = 'product' | 'avatar';

export interface UploadImageResponse {
  url: string;
  key: string;
}

export interface DeleteImageRequest {
  url: string;
}

export interface Announcement {
  id: string;
  kind: string;
  title: string;
  body: string;
  priority: number;
  [key: string]: unknown;
}

export interface AnnouncementsActiveResponse {
  ok: true;
  items: Announcement[];
}

export interface AnnouncementAckRequest {
  id: string;
}

export interface FucLookupRequest {
  carnetIdentidad: string;
}

export interface FucLookupResponse {
  carnetIdentidad: string;
  fullName: string;
  primerNombre: string;
  fromCache: boolean;
  [key: string]: unknown;
}

export interface DispatcherOfflineFulfillRequest {
  orderId: string;
  /** ISO 8601. */
  occurredAt: string;
  pickupPin?: string;
  markPaid?: boolean;
  markDelivered?: boolean;
}

export interface DispatcherOfflineFulfillResponse {
  ok: true;
  paidAt?: string | null;
  deliveredAt?: string | null;
  [key: string]: unknown;
}

export interface BuyerAssistantStatusResponse {
  available: boolean;
}

export interface BuyerAssistantChatRequest {
  /** UIMessage[] del Vercel AI SDK. */
  messages: unknown[];
  locale: 'es' | 'en';
  pathname?: string;
  deviceId?: string;
}

export interface LogClientErrorRequest {
  message: string;
}

export interface HealthResponse {
  ok: true;
  checks: Record<string, unknown>;
}

/* ------------------------------------------------------------------ */
/* SSE (2.5)                                                          */
/* ------------------------------------------------------------------ */

export interface NotificationsHealthResponse {
  status: 'ok' | (string & {});
  activeConnections: number;
  activeUsers: number;
  uptimeSeconds: number;
  memory: Record<string, unknown>;
}

export interface NotificationAckRequest {
  /** También se acepta `notificationId`. */
  id?: string;
  notificationId?: string;
}

export interface NotificationAckResponse {
  ok: true;
  acknowledged: true;
  id: string;
}

/* ------------------------------------------------------------------ */
/* GraphQL: catálogo, carrito, pedidos (2.6)                          */
/* ------------------------------------------------------------------ */

export type StockAvailabilityTier = 'AVAILABLE' | 'LOW' | 'OUT';

/** Producto (campos citados en la guía; el resto queda abierto). */
export interface Product {
  id: string;
  description?: string;
  stockAvailabilityTier: StockAvailabilityTier;
  isInStock: boolean;
  /** En comprador llega siempre 0. */
  inventory?: number;
  deliveryOptions?: unknown;
  paymentPriceRules?: unknown;
  dailyMinQuantityPerUser?: number | null;
  dailyMaxQuantityPerUser?: number | null;
  highDemandReservationQueue?: unknown;
  seller?: unknown;
  reviews?: unknown;
  [key: string]: unknown;
}

export interface PaginatedProducts {
  products: Product[];
  total: number;
  page: number;
  totalPages: number;
  hasNextPage: boolean;
}

export interface ShopPageBootstrap {
  categories: unknown[];
  featuredProducts: Product[];
  productPriceBounds: { min: number; max: number };
}

export interface UserProductDailyUsage {
  orderedToday: number;
  inCart: number;
  total: number;
  dailyMinQuantityPerUser: number | null;
  dailyMaxQuantityPerUser: number | null;
  remaining: number | null;
}

export interface PickupBranch {
  id: string;
  name: string;
  address: string;
  /** Horario libre o JSON serializado (días / franjas). */
  schedule: string;
  /** Sucursal principal del seller cuando la API lo indica. */
  isDefault?: boolean;
  acceptsPayAtPickup: boolean;
  acceptsEfectivo: boolean;
  acceptsZelle: boolean;
  acceptsTransfermovilPayment: boolean;
  acceptsLaberintoPayment: boolean;
}

/** Carrito: la guía no detalla campos. */
export type Cart = Record<string, unknown>;

export type CartReservationJobStatus =
  | 'QUEUED'
  | 'PROCESSING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED'
  | (string & {});

export interface CartReservationJob {
  id: string;
  status: CartReservationJobStatus;
  /** Docs lo citan; prod buyer no lo expone — no pedirlo en GraphQL. */
  position?: number | null;
  errorMessage?: string | null;
  [key: string]: unknown;
}

/** Payload en claro de x3c8d (Add to Cart). */
export interface AddToCartPayload {
  productId: string;
  quantity: number;
  /** Token de `sync`. */
  cx: string;
  /** Token de `purchase-intent`. */
  pi?: string;
}

export interface AddToCartResult {
  cart: Cart;
  job: CartReservationJob | null;
  quantityCapped: boolean;
  stockAvailabilityTier: StockAvailabilityTier;
}

/** Payload en claro de x3c8e (Create Order). */
export interface CreateOrderPayload {
  shippingAddressId: string;
  paymentMethod: string;
  itemDeliveryMethods: ItemDeliveryMethod[];
  transactionId?: string;
  cx: string;
}

/** Pedido: campos citados en la guía; el resto queda abierto. */
export interface Order {
  id: string;
  orderNumber?: string;
  paymentStatus?: string;
  orderStatus?: string;
  rootOrderId?: string | null;
  subOrders?: Order[];
  items?: unknown[];
  pickupPin?: string | null;
  [key: string]: unknown;
}
