export type ScreenName =
  | 'login'
  | 'registro'
  | 'recuperar'
  | 'recuperarNueva'
  | 'shop'
  | 'verificarEmail'
  | 'cuentaSuspendida'
  | 'accesoRestringido'
  | 'forceUpdate'
  | 'unauthorized'
  | 'pedidos'
  | 'cuenta';

export type ScreenParams = {
  login: undefined;
  registro: undefined;
  recuperar: undefined;
  recuperarNueva: { token?: string };
  /** `productId` llega por deep link `product/:id`. */
  shop: { productId?: string };
  verificarEmail: { token?: string };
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
  };
  unauthorized: undefined;
  /**
   * `highlightOrderNumber`: pedido a resaltar (p. ej. tras un pago sin respuesta).
   * `orderId`: abre `OrderDetailScreen` (P8) dentro del tab Pedidos.
   */
  pedidos: { highlightOrderNumber?: string; orderId?: string };
  cuenta: undefined;
};

export type NavigateFn = <S extends ScreenName>(
  screen: S,
  params?: ScreenParams[S],
) => void;
