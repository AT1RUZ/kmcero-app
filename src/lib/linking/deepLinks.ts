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

/** Token desde `?token=` (legado) o `#token=` (formato real del correo de reset). */
export function extractResetTokenFromUrl(url: string, queryToken?: string): string | undefined {
  if (typeof queryToken === 'string' && queryToken.trim()) return queryToken.trim();
  const hashIdx = url.indexOf('#');
  if (hashIdx < 0) return undefined;
  const hash = url.slice(hashIdx + 1);
  if (!hash) return undefined;
  try {
    const params = new URLSearchParams(hash.includes('=') ? hash : `token=${hash}`);
    const fromHash = params.get('token');
    if (fromHash && fromHash.trim()) return fromHash.trim();
  } catch {
    // ignore
  }
  const m = /^token=([^&]+)/i.exec(hash);
  return m?.[1] ? decodeURIComponent(m[1]) : undefined;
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
    const queryToken =
      typeof parsed.queryParams?.token === 'string' ? parsed.queryParams.token : undefined;
    const token = extractResetTokenFromUrl(url, queryToken);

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

    // product/:id — path o host estilo kmcero://product/abc (también plural productos/products)
    const productIdx = segments.findIndex((s) =>
      ['product', 'producto', 'productos', 'products'].includes(s),
    );
    if (productIdx >= 0 && segments[productIdx + 1]) {
      return { screen: 'shop', params: { productId: segments[productIdx + 1] } };
    }
    if (['product', 'producto', 'productos', 'products'].includes(host)) {
      const id = segments[0] || (typeof parsed.queryParams?.id === 'string' ? parsed.queryParams.id : undefined);
      if (id) return { screen: 'shop', params: { productId: id } };
    }
  } catch {
    return null;
  }
  return null;
}
