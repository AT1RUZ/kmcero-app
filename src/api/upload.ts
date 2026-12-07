/**
 * Subida de imagen vía POST /api/upload-image (04 §5.10).
 * Multipart con Bearer; sin x-dp (guía: withDevicePass false).
 * `expo-image-picker` se carga en runtime (tolerante a node_modules incompleto).
 */

import { Platform } from 'react-native';
import { apiRequest } from './httpClient';
import { apiErrorFromHttp, createApiError } from './errors';
import type { UploadContext, UploadImageResponse } from './types';

export type PickedUpload = {
  uri: string;
  fileName: string;
  mimeType: string;
};

type ExpoImagePicker = typeof import('expo-image-picker');

function getImagePicker(): ExpoImagePicker | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-image-picker') as ExpoImagePicker;
  } catch {
    return null;
  }
}

export async function pickImageFromLibrary(): Promise<PickedUpload | null> {
  const ImagePicker = getImagePicker();
  if (!ImagePicker) {
    throw createApiError(
      'UNKNOWN',
      'expo-image-picker no está instalado. Ejecuta npm install y reinténtalo.',
    );
  }

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    throw createApiError('FORBIDDEN', 'Permiso de galería denegado.');
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    quality: 0.85,
  });
  if (picked.canceled || !picked.assets[0]) return null;

  const asset = picked.assets[0];
  return {
    uri: asset.uri,
    fileName: asset.fileName ?? `upload_${Date.now()}.jpg`,
    mimeType: asset.mimeType ?? 'image/jpeg',
  };
}

/**
 * Sube un asset ya elegido. En React Native FormData acepta `{ uri, name, type }`.
 */
export async function uploadImageFile(
  file: PickedUpload,
  context: UploadContext,
): Promise<UploadImageResponse> {
  const form = new FormData();
  form.append('context', context);

  if (Platform.OS === 'web') {
    const blobRes = await fetch(file.uri);
    const blob = await blobRes.blob();
    form.append('file', blob, file.fileName);
  } else {
    form.append('file', {
      uri: file.uri,
      name: file.fileName,
      type: file.mimeType,
    } as unknown as Blob);
  }

  const res = await apiRequest({
    method: 'POST',
    path: '/api/upload-image',
    body: form,
    withAuth: true,
    withDevicePass: false,
    timeoutMs: 30_000,
    maxRetries: 1,
  });

  const json = (typeof res.body === 'object' && res.body !== null ? res.body : {}) as UploadImageResponse & {
    error?: string;
  };
  if (!res.ok || !json.url) {
    throw apiErrorFromHttp({
      status: res.status,
      body: json.error ? { error: json.error } : res.body,
    });
  }
  return { url: json.url, key: json.key ?? '' };
}

/** Picker + upload en un paso. Devuelve null si el usuario cancela. */
export async function pickAndUploadImage(context: UploadContext): Promise<string | null> {
  const file = await pickImageFromLibrary();
  if (!file) return null;
  const uploaded = await uploadImageFile(file, context);
  return uploaded.url;
}
