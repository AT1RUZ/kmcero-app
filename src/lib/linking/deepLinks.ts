/**
 * Parsing de deep links (04 §5.12). Sin side-effects: la navegación la hace App.tsx.
 */

import * as Linking from 'expo-linking';
import type { ScreenName, ScreenParams } from '../../navigation/types';

export type DeepLinkRoute = {
  screen: ScreenName;
  params?: ScreenParams[ScreenName];
};

function pathSegments(path: string | null | undefined): string[] {
  return (path ?? '')
    .replace(/^\//, '')
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Interpreta `kmcero://…` o `https://www.kmcero.cu/…`.
 * Soporta verificar-email, reset-password y `product/:id`.
 */
export function parseDeepLink(url: string): DeepLinkRoute | null {
  try {
    const parsed = Linking.parse(url);
    const segments = pathSegments(parsed.path);
    const pathJoined = segments.join('/');
    const host = (parsed.hostname ?? '').toLowerCase();
    const token =
      typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token : undefined;

    if (
      pathJoined.includes('verificar-email') ||
      pathJoined.includes('verify-email') ||
      host === 'verificar-email'
    ) {
      return { screen: 'verificarEmail', params: { token } };
    }

    if (
      pathJoined.includes('reset-password') ||
      pathJoined.includes('recuperar') ||
      pathJoined.includes('new-password')
    ) {
      return { screen: 'recuperarNueva', params: { token } };
    }

    // product/:id — path o host estilo kmcero://product/abc
    const productIdx = segments.findIndex((s) => s === 'product' || s === 'producto');
    if (productIdx >= 0 && segments[productIdx + 1]) {
      return { screen: 'shop', params: { productId: segments[productIdx + 1] } };
    }
    if (host === 'product' || host === 'producto') {
      const id = segments[0] || (typeof parsed.queryParams?.id === 'string' ? parsed.queryParams.id : undefined);
      if (id) return { screen: 'shop', params: { productId: id } };
    }
  } catch {
    return null;
  }
  return null;
}
