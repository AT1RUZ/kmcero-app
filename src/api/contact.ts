/**
 * Canal B — POST /api/contact (formulario SMTP al admin).
 * Público (sin JWT); requiere x-dp + captcha SVG en producción.
 * Ruta canónica fija (no alias V2).
 */

import { ensureFreshDevicePass } from './attest';
import { REST_ENDPOINTS } from './endpoints';
import { apiRequestJson } from './httpClient';
import type { ContactMessageRequest, ContactMessageResponse } from './types';

export async function submitContactMessage(
  input: ContactMessageRequest,
): Promise<ContactMessageResponse> {
  await ensureFreshDevicePass(false);
  return apiRequestJson<ContactMessageResponse>({
    method: 'POST',
    path: REST_ENDPOINTS.contact.path,
    body: JSON.stringify({
      email: input.email.trim().toLowerCase(),
      name: input.name?.trim() ? input.name.trim() : undefined,
      message: input.message.trim(),
      svgCaptchaId: input.svgCaptchaId.trim(),
      svgCaptchaAnswer: input.svgCaptchaAnswer.trim(),
      mobile: true,
    }),
    withAuth: false,
    withDevicePass: true,
    noAutoRetry: true,
  });
}
