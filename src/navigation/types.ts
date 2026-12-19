export type ScreenName =
  | 'login'
  | 'registro'
  | 'recuperar'
  | 'recuperarNueva'
  | 'shop'
  | 'checkout'
  | 'verificarEmail'
  | 'cuentaSuspendida'
  | 'accesoRestringido'
  | 'forceUpdate'
  | 'unauthorized'
  | 'pedidos'
  | 'cuenta';

/** Tabs del shell buyer autenticado (P2.1). */
export type BuyerTab = 'shop' | 'pedidos' | 'cuenta';

/**
 * Pantallas hijas del hub «Más» (C4 / P2).
 * `undefined` / omitido = menú hub. Pedidos es shortcut de tab, no section.
 */
export type CuentaSection =
  | 'profile'
  | 'addresses'
  | 'notifications'
  | 'settings'
  | 'updates'
  | 'contacts'
  | 'developerFeedback';

export type ScreenParams = {
  /**
   * `notice: 'session_expired'` muestra el aviso de sesión caducada (sin pantalla
   * muerta); `email` precarga el correo de la sesión que expiró.
   */
  login: { notice?: 'session_expired'; email?: string } | undefined;
  registro: undefined;
  /** `from: 'perfil'` vuelve a Más → Perfil; `email` precarga el correo. */
  recuperar: { email?: string; from?: 'login' | 'perfil' };
  recuperarNueva: { token?: string };
  /** `productId` llega por deep link `product/:id`. */
  shop: { productId?: string };
  /** Checkout a pantalla completa (desde carrito). */
  checkout: undefined;
  /** `token` desde deep link; `email` precarga tras registro/login sin verificar. */
  verificarEmail: { token?: string; email?: string };
  cuentaSuspendida: {
    reason?: string;
    permanent?: boolean;
    expiresAt?: string;
    contact?: Record<string, unknown>;
  };
  accesoRestringido: {
    notice?: unknown;
    contact?: { telegramUrl?: string; siteName?: string };
    retryAfterSec?: number;
  };
  /** Soft (`forceUpdate=false`) o hard (`forceUpdate=true`) desde `GET /api/app/version` / mínimo local. */
  forceUpdate: {
    forceUpdate: boolean;
    updateUrl?: string;
    message?: string;
    latestVersionName?: string;
    latestVersionCode?: number;
    currentVersionName?: string;
    currentVersionCode?: number;
  };
  unauthorized: undefined;
  /**
   * `highlightOrderNumber`: pedido a resaltar (p. ej. tras un pago sin respuesta).
   * `orderId`: abre `OrderDetailScreen` (P8) dentro del tab Pedidos.
   */
  pedidos: { highlightOrderNumber?: string; orderId?: string };
  /** Hub Más; `section` abre pantalla hija (C4). */
  cuenta: { section?: CuentaSection };
};

export type NavigateFn = <S extends ScreenName>(
  screen: S,
  params?: ScreenParams[S],
) => void;
