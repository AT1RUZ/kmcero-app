export type ScreenName =
  | 'login'
  | 'registro'
  | 'recuperar'
  | 'recuperarNueva'
  | 'shop'
  | 'verificarEmail'
  | 'cuentaSuspendida'
  | 'accesoRestringido'
  | 'unauthorized';

export type ScreenParams = {
  login: undefined;
  registro: undefined;
  recuperar: undefined;
  recuperarNueva: { token?: string };
  shop: undefined;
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
  unauthorized: undefined;
};

export type NavigateFn = <S extends ScreenName>(
  screen: S,
  params?: ScreenParams[S],
) => void;
