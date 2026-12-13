/**
 * Validación local de carnet + documentos GraphQL alineados con schema prod
 * (Prisma Address → AddressInput: name/recipient/street/city/state/identityCard).
 */

import { apiErrorFromGraphql, apiErrorFromHttp, createApiError, isUserFacingServerMessage } from './errors';
import { mapAddressSaveError } from './addressSaveErrors';
import {
  DEFAULT_ADDRESS_COUNTRY,
  DEFAULT_ADDRESS_LATITUDE,
  DEFAULT_ADDRESS_LONGITUDE,
  DEFAULT_ADDRESS_ZIP_CODE,
  isCubanIdCardFormat,
  isCubanZipCode,
} from './addressValidation';
import {
  ADDRESS_MUTATIONS,
  createAddress,
  fetchMyAddresses,
  fucLookupUserMessage,
  isFucNotFoundError,
  toAddressInput,
  updateAddress,
} from './shop';
import { t } from '../i18n';

const mockGraphqlRequest = jest.fn();

jest.mock('./graphqlClient', () => ({
  graphqlRequest: (...args: unknown[]) => mockGraphqlRequest(...args),
}));

describe('isCubanIdCardFormat', () => {
  it('acepta 11 dígitos', () => {
    expect(isCubanIdCardFormat('85010112345')).toBe(true);
  });

  it('rechaza longitudes incorrectas', () => {
    expect(isCubanIdCardFormat('123')).toBe(false);
    expect(isCubanIdCardFormat('850101123456')).toBe(false);
  });

  it('ignora no-dígitos al contar', () => {
    expect(isCubanIdCardFormat('8501-0112-345')).toBe(true);
  });
});

describe('ADDRESS_MUTATIONS schema prod (Prisma fields)', () => {
  const forbiddenAliases = [
    'label',
    'fullName',
    'line1',
    'municipality',
    'province',
    'identityDocumentNumber',
    'CreateAddressInput',
    'UpdateAddressInput',
  ];

  const requiredFields = [
    'name',
    'recipient',
    'phone',
    'street',
    'city',
    'state',
    'zipCode',
    'country',
    'latitude',
    'longitude',
    'identityDocumentType',
    'identityCard',
    'isDefault',
  ];

  it('create usa AddressInput (no CreateAddressInput)', () => {
    expect(ADDRESS_MUTATIONS.create).toContain('$input: AddressInput!');
    expect(ADDRESS_MUTATIONS.create).not.toContain('CreateAddressInput');
    expect(ADDRESS_MUTATIONS.create).toContain('createAddress(input: $input)');
  });

  it('update usa id + AddressInput (no UpdateAddressInput embebido)', () => {
    expect(ADDRESS_MUTATIONS.update).toContain('$id: ID!');
    expect(ADDRESS_MUTATIONS.update).toContain('$input: AddressInput!');
    expect(ADDRESS_MUTATIONS.update).toContain('updateAddress(id: $id, input: $input)');
    expect(ADDRESS_MUTATIONS.update).not.toContain('UpdateAddressInput');
  });

  it('selection set solo pide campos Prisma/GraphQL reales', () => {
    for (const doc of [ADDRESS_MUTATIONS.create, ADDRESS_MUTATIONS.update]) {
      for (const field of requiredFields) {
        expect(doc).toMatch(new RegExp(`\\b${field}\\b`));
      }
      for (const alias of forbiddenAliases) {
        expect(doc).not.toMatch(new RegExp(`\\b${alias}\\b`));
      }
    }
  });
});

describe('toAddressInput', () => {
  it('trimea campos, limpia carnet y rellena zip/country/lat/lng con defaults Cuba', () => {
    const out = toAddressInput({
      name: '  Casa  ',
      recipient: ' Ana Pérez ',
      phone: '51234567',
      street: ' Calle 1 ',
      city: ' Plaza ',
      state: ' La Habana ',
      zipCode: '',
      country: '',
      latitude: Number.NaN,
      longitude: Number.NaN,
      identityDocumentType: 'ID_CARD',
      identityCard: '8501-0112-345',
    });
    expect(out).toEqual({
      name: 'Casa',
      recipient: 'Ana Pérez',
      phone: '51234567',
      street: 'Calle 1',
      city: 'Plaza',
      state: 'La Habana',
      zipCode: DEFAULT_ADDRESS_ZIP_CODE,
      country: DEFAULT_ADDRESS_COUNTRY,
      latitude: DEFAULT_ADDRESS_LATITUDE,
      longitude: DEFAULT_ADDRESS_LONGITUDE,
      identityDocumentType: 'ID_CARD',
      identityCard: '85010112345',
    });
  });

  it('conserva zip/country/lat/lng enviados', () => {
    const out = toAddressInput({
      name: null,
      recipient: 'Ana',
      phone: '51234567',
      street: 'Calle 1',
      city: 'Plaza',
      state: 'La Habana',
      zipCode: ' 11300 ',
      country: ' Cuba ',
      latitude: 23.05,
      longitude: -82.4,
      identityDocumentType: 'ID_CARD',
      identityCard: '85010112345',
    });
    expect(out.zipCode).toBe('11300');
    expect(out.country).toBe('Cuba');
    expect(out.latitude).toBe(23.05);
    expect(out.longitude).toBe(-82.4);
  });
});

describe('mapAddressSaveError', () => {
  it('mapea Field latitude a error de ubicación', () => {
    const mapped = mapAddressSaveError(
      apiErrorFromGraphql({
        message:
          'Variable "$input" got invalid value { name: "Casa" }; Field "latitude" of required type "Float!" was not provided.',
        extensions: { code: 'BAD_USER_INPUT' },
      }),
    );
    expect(mapped.fieldErrors.location).toBe(t('address_location_missing'));
    expect(mapped.formError).toBeNull();
  });

  it('sin campo GraphQL deja banner general', () => {
    const mapped = mapAddressSaveError(
      createApiError('NETWORK_ERROR', 'Error de red', { userFacing: true }),
    );
    expect(mapped.fieldErrors).toEqual({});
    expect(mapped.formError).toBeTruthy();
  });
});

describe('createAddress / updateAddress variables', () => {
  const sampleInput = {
    name: 'Casa',
    recipient: 'Ana Pérez',
    phone: '51234567',
    street: 'Calle 1 #2',
    city: 'Plaza',
    state: 'La Habana',
    zipCode: DEFAULT_ADDRESS_ZIP_CODE,
    country: DEFAULT_ADDRESS_COUNTRY,
    latitude: DEFAULT_ADDRESS_LATITUDE,
    longitude: DEFAULT_ADDRESS_LONGITUDE,
    identityDocumentType: 'ID_CARD' as const,
    identityCard: '85010112345',
    isDefault: true,
  };

  const sampleAddr = {
    id: 'addr1',
    name: 'Casa',
    recipient: sampleInput.recipient,
    phone: sampleInput.phone,
    street: sampleInput.street,
    city: sampleInput.city,
    state: sampleInput.state,
    zipCode: sampleInput.zipCode,
    country: sampleInput.country,
    latitude: sampleInput.latitude,
    longitude: sampleInput.longitude,
    identityDocumentType: 'ID_CARD',
    identityCard: sampleInput.identityCard,
    isDefault: true,
  };

  beforeEach(() => {
    mockGraphqlRequest.mockReset();
  });

  it('createAddress envía AddressInput Prisma con zipCode/country/lat/lng', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ createAddress: sampleAddr });
    await createAddress(sampleInput);
    expect(mockGraphqlRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        operationName: 'CreateAddress',
        variables: { input: sampleInput },
        query: expect.stringContaining('$input: AddressInput!'),
      }),
    );
    const sent = mockGraphqlRequest.mock.calls[0][0].variables.input as Record<string, unknown>;
    expect(sent).not.toHaveProperty('label');
    expect(sent).not.toHaveProperty('fullName');
    expect(sent).not.toHaveProperty('line1');
    expect(sent).not.toHaveProperty('municipality');
    expect(sent).not.toHaveProperty('province');
    expect(sent).not.toHaveProperty('identityDocumentNumber');
    expect(sent.zipCode).toBe(DEFAULT_ADDRESS_ZIP_CODE);
    expect(sent.country).toBe(DEFAULT_ADDRESS_COUNTRY);
    expect(sent.latitude).toBe(DEFAULT_ADDRESS_LATITUDE);
    expect(sent.longitude).toBe(DEFAULT_ADDRESS_LONGITUDE);
  });

  it('updateAddress separa id del input e incluye zipCode/lat/lng', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ updateAddress: sampleAddr });
    await updateAddress({ id: 'addr1', ...sampleInput });
    expect(mockGraphqlRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        operationName: 'UpdateAddress',
        variables: { id: 'addr1', input: sampleInput },
        query: expect.stringContaining('updateAddress(id: $id, input: $input)'),
      }),
    );
    const sent = mockGraphqlRequest.mock.calls[0][0].variables.input as Record<string, unknown>;
    expect(sent).toHaveProperty('zipCode', DEFAULT_ADDRESS_ZIP_CODE);
    expect(sent).toHaveProperty('country', DEFAULT_ADDRESS_COUNTRY);
    expect(sent).toHaveProperty('latitude', DEFAULT_ADDRESS_LATITUDE);
    expect(sent).toHaveProperty('longitude', DEFAULT_ADDRESS_LONGITUDE);
  });

  it('normalize mapea campos Prisma a UX (name→label, recipient→fullName, …)', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({ createAddress: sampleAddr });
    const addr = await createAddress(sampleInput);
    expect(addr.label).toBe('Casa');
    expect(addr.fullName).toBe('Ana Pérez');
    expect(addr.line1).toBe('Calle 1 #2');
    expect(addr.municipality).toBe('Plaza');
    expect(addr.province).toBe('La Habana');
    expect(addr.zipCode).toBe(DEFAULT_ADDRESS_ZIP_CODE);
    expect(addr.identityDocumentNumber).toBe('85010112345');
  });

  it('fetchMyAddresses deduplica por id', async () => {
    mockGraphqlRequest.mockResolvedValueOnce({
      myAddresses: [sampleAddr, { ...sampleAddr }, { ...sampleAddr, id: 'addr2', name: 'Trabajo' }],
    });
    const list = await fetchMyAddresses();
    expect(list.map((a) => a.id)).toEqual(['addr1', 'addr2']);
  });
});

describe('isCubanZipCode', () => {
  it('acepta 5 dígitos', () => {
    expect(isCubanZipCode('10400')).toBe(true);
    expect(isCubanZipCode(' 11300 ')).toBe(true);
  });

  it('rechaza vacíos u otros formatos', () => {
    expect(isCubanZipCode('')).toBe(false);
    expect(isCubanZipCode('1040')).toBe(false);
    expect(isCubanZipCode('104000')).toBe(false);
  });
});

describe('mensaje user-facing al fallar guardado de dirección', () => {
  it('oculta jerga GraphQL de tipo desconocido', () => {
    const err = apiErrorFromGraphql({
      message: 'Unknown type "CreateAddressInput". Did you mean "AddressInput"?',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    expect(isUserFacingServerMessage(err.message, err.serverCode)).toBe(false);
    expect(err.userFacing).toBe(false);
  });

  it('oculta jerga GraphQL de campo label/fullName inexistente', () => {
    const errLabel = apiErrorFromGraphql({
      message: 'Cannot query field "label" on type "Address". Did you mean "name"?',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    expect(isUserFacingServerMessage(errLabel.message, errLabel.serverCode)).toBe(false);

    const errFull = apiErrorFromGraphql({
      message: 'Cannot query field "fullName" on type "Address". Did you mean "name"?',
      extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
    });
    expect(isUserFacingServerMessage(errFull.message, errFull.serverCode)).toBe(false);
  });
});

describe('fucLookup Not found (404 esperado)', () => {
  it('detecta 404 con cuerpo not_found / Not found', () => {
    const err = apiErrorFromHttp({
      status: 404,
      body: { code: 'not_found', error: 'Not found.' },
    });
    expect(isFucNotFoundError(err)).toBe(true);
    expect(fucLookupUserMessage(err)).toBe(t('address_fuc_not_found'));
  });

  it('no trata como FUC-miss un 404 vacío de infra', () => {
    const err = apiErrorFromHttp({ status: 404, body: '' });
    expect(err.code).toBe('NOT_FOUND_EMPTY');
    expect(isFucNotFoundError(err)).toBe(false);
  });

  it('otros errores FUC usan fallback genérico', () => {
    const err = createApiError('RATE_LIMITED', 'rate_limited', { httpStatus: 429 });
    expect(isFucNotFoundError(err)).toBe(false);
    expect(fucLookupUserMessage(err)).toContain(t('error_rate_limited'));
  });
});
