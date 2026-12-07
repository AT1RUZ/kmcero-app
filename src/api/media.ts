/**
 * Imágenes de `/api/media/[...path]` (01 §2.4, 04 nota de catálogo).
 * `<Image source={{ uri }}>` en Android sale con UA `okhttp/*` (403 vacío del middleware):
 * se adjuntan UA oficial + cabeceras de navegador de imagen, nunca JWT/x-dp/x-cs.
 */

import type { ImageURISource } from 'react-native';

import { API_BASE_URL, API_BASE_URL_ALIAS, BROWSER_HEADERS, OFFICIAL_USER_AGENT } from './config';

/** Cabeceras que enviaría Chrome al cargar un `<img>` del mismo origen. */
export const MEDIA_IMAGE_HEADERS: Readonly<Record<string, string>> = {
  'User-Agent': OFFICIAL_USER_AGENT,
  Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  'Accept-Language': BROWSER_HEADERS['Accept-Language'],
  'Sec-Fetch-Dest': 'image',
  'Sec-Fetch-Mode': 'no-cors',
  'Sec-Fetch-Site': 'same-origin',
  'sec-ch-ua': BROWSER_HEADERS['sec-ch-ua'],
  'sec-ch-ua-mobile': BROWSER_HEADERS['sec-ch-ua-mobile'],
  'sec-ch-ua-platform': BROWSER_HEADERS['sec-ch-ua-platform'],
};

function isOwnBackendUrl(url: string): boolean {
  return [API_BASE_URL, API_BASE_URL_ALIAS].some((base) => url === base || url.startsWith(`${base}/`));
}

/**
 * Variante `.thumb.webp` (generada on-demand por el backend) para listados.
 * Solo para URLs `/api/media/`; las que ya son variante se devuelven igual.
 */
export function toMediaThumbnailUrl(url: string): string {
  const qIndex = url.search(/[?#]/);
  const path = qIndex === -1 ? url : url.slice(0, qIndex);
  const suffix = qIndex === -1 ? '' : url.slice(qIndex);
  if (!path.includes('/api/media/')) return url;
  if (/\.(thumb|md)\.webp$/i.test(path)) return url;
  const fileStart = path.lastIndexOf('/') + 1;
  const file = path.slice(fileStart);
  const dot = file.lastIndexOf('.');
  const base = dot > 0 ? file.slice(0, dot) : file;
  return `${path.slice(0, fileStart)}${base}.thumb.webp${suffix}`;
}

/** `source` para `<Image>`: cabeceras oficiales solo hacia nuestro backend. */
export function mediaImageSource(uri: string): ImageURISource {
  return isOwnBackendUrl(uri) ? { uri, headers: { ...MEDIA_IMAGE_HEADERS } } : { uri };
}
