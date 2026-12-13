/**
 * Mapea errores de create/update address a campos del formulario buyer
 * (o banner general si no hay campo asociado).
 */

import { ApiError } from './errors';
import { t, userErrorMessage } from '../i18n';

export type AddressFormField =
  | 'label'
  | 'carnet'
  | 'fullName'
  | 'phone'
  | 'line1'
  | 'municipality'
  | 'province'
  | 'location';

export type AddressFieldErrors = Partial<Record<AddressFormField, string>>;

export type AddressSaveErrorMapped = {
  fieldErrors: AddressFieldErrors;
  formError: string | null;
};

const GRAPHQL_FIELD_TO_UI: Record<string, AddressFormField> = {
  name: 'label',
  recipient: 'fullName',
  phone: 'phone',
  street: 'line1',
  city: 'municipality',
  state: 'province',
  identitycard: 'carnet',
  identitydocumenttype: 'carnet',
  identitydocumentnumber: 'carnet',
  latitude: 'location',
  longitude: 'location',
};

function uiFieldFromGraphqlName(raw: string): AddressFormField | null {
  const key = raw.trim().toLowerCase();
  return GRAPHQL_FIELD_TO_UI[key] ?? null;
}

/** Extrae nombres GraphQL citados en mensajes de validación. */
function extractGraphqlFieldNames(message: string): string[] {
  const found: string[] = [];
  const re = /Field "([^"]+)"/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(message))) {
    found.push(m[1]);
  }
  if (found.length === 0) {
    const arg = /argument "([^"]+)"/i.exec(message);
    if (arg) found.push(arg[1]);
  }
  return found;
}

function messageForField(field: AddressFormField, serverMsg: string): string {
  if (field === 'location') {
    if (/latitude|longitude|Float!|coordenad|coords?/i.test(serverMsg)) {
      return t('address_location_missing');
    }
    return t('address_location_missing');
  }
  if (field === 'carnet' && /identity|carnet|ID_CARD/i.test(serverMsg)) {
    return t('address_carnet_invalid');
  }
  if (field === 'phone' && /phone|tel[eé]fono/i.test(serverMsg)) {
    return t('checkout_phone_invalid');
  }
  const friendly = isLikelyUserFacingFieldMsg(serverMsg) ? serverMsg.trim() : null;
  return friendly || t('address_field_invalid');
}

function isLikelyUserFacingFieldMsg(msg: string): boolean {
  if (!msg.trim()) return false;
  if (/Variable "\$|Cannot query|Unknown type|GRAPHQL_|Float!|String!|prisma/i.test(msg)) {
    return false;
  }
  return msg.length < 160;
}

/**
 * Interpreta un error de guardado: campos inline + banner si no hay mapeo.
 */
export function mapAddressSaveError(err: unknown): AddressSaveErrorMapped {
  const rawMsg =
    err instanceof ApiError
      ? err.message
      : err instanceof Error
        ? err.message
        : String(err ?? '');

  const fieldErrors: AddressFieldErrors = {};
  for (const name of extractGraphqlFieldNames(rawMsg)) {
    const ui = uiFieldFromGraphqlName(name);
    if (ui) fieldErrors[ui] = messageForField(ui, rawMsg);
  }

  // Pistas por nombre de campo aunque GraphQL no use "Field \"…\""
  if (!fieldErrors.location && /latitude|longitude/i.test(rawMsg)) {
    fieldErrors.location = t('address_location_missing');
  }
  if (!fieldErrors.carnet && /identityCard|identity.?document/i.test(rawMsg)) {
    fieldErrors.carnet = t('address_carnet_invalid');
  }
  if (!fieldErrors.phone && /\bphone\b/i.test(rawMsg)) {
    fieldErrors.phone = t('checkout_phone_invalid');
  }

  const hasFields = Object.keys(fieldErrors).length > 0;
  const formError = hasFields
    ? null
    : userErrorMessage(err, 'address_save_failed');

  return { fieldErrors, formError };
}
