/**
 * `resendVerificationEmail` devuelve `ResendVerificationEmailPayload!`.
 * El parser debe aceptar tanto un booleano (backend A) como `{ success, message }`
 * (backend B) y no presentar como éxito un `success: false` (cooldown/SMTP).
 */

const mockGraphqlRequest = jest.fn();

jest.mock('./graphqlClient', () => ({
  graphqlRequest: (...args: unknown[]) => mockGraphqlRequest(...args),
  opaqueMutation: jest.fn(),
}));

import { createApiError } from './errors';
import {
  normalizeResendVerification,
  resendVerificationEmailDetailed,
} from './auth';

describe('normalizeResendVerification', () => {
  it('acepta un booleano', () => {
    expect(normalizeResendVerification(true)).toEqual({ success: true, message: null });
    expect(normalizeResendVerification(false)).toEqual({ success: false, message: null });
  });

  it('lee success + message del payload objeto', () => {
    expect(
      normalizeResendVerification({ success: true, message: 'Correo enviado.' }),
    ).toEqual({ success: true, message: 'Correo enviado.' });
  });

  it('expone el motivo del servidor cuando success es false', () => {
    expect(
      normalizeResendVerification({
        success: false,
        message: 'Espera 60 segundos antes de volver a solicitar el correo.',
      }),
    ).toEqual({
      success: false,
      message: 'Espera 60 segundos antes de volver a solicitar el correo.',
    });
  });

  it('objeto sin success/ok se considera correcto (payload parcial)', () => {
    expect(normalizeResendVerification({ message: 'ok' })).toEqual({
      success: true,
      message: 'ok',
    });
  });

  it('respeta ok:false con su mensaje (cooldown/SMTP)', () => {
    expect(normalizeResendVerification({ ok: false, message: 'Espera 60 segundos.' })).toEqual({
      success: false,
      message: 'Espera 60 segundos.',
    });
  });

  it('null/undefined no se consideran éxito', () => {
    expect(normalizeResendVerification(null).success).toBe(false);
    expect(normalizeResendVerification(undefined).success).toBe(false);
  });
});

describe('resendVerificationEmailDetailed', () => {
  beforeEach(() => mockGraphqlRequest.mockReset());

  it('si el schema no tiene ok/message, reintenta con __typename', async () => {
    mockGraphqlRequest
      .mockRejectedValueOnce(
        createApiError('UNKNOWN', 'Cannot query field "ok" on type "ResendVerificationEmailPayload".', {
          serverCode: 'GRAPHQL_VALIDATION_FAILED',
          httpStatus: 400,
        }),
      )
      .mockResolvedValueOnce({
        resendVerificationEmail: { __typename: 'ResendVerificationEmailPayload' },
      });

    const result = await resendVerificationEmailDetailed();

    expect(result).toEqual({ success: true, message: null });
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(2);
    expect(mockGraphqlRequest.mock.calls[0][0].query).toContain('ok message');
    expect(mockGraphqlRequest.mock.calls[1][0].query).toContain('__typename');
  });

  it('propaga errores que no son de validación (p. ej. SMTP 500)', async () => {
    const err = createApiError('UNKNOWN', 'No se pudo enviar el correo.', {
      serverCode: 'INTERNAL_SERVER_ERROR',
      httpStatus: 200,
    });
    mockGraphqlRequest.mockRejectedValueOnce(err);

    await expect(resendVerificationEmailDetailed()).rejects.toBe(err);
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(1);
  });

  it('si el payload es escalar, usa la mutación sin selection set', async () => {
    const validation = createApiError(
      'UNKNOWN',
      'Field "resendVerificationEmail" must not have a selection since type "Boolean!" has no subfields.',
      { serverCode: 'GRAPHQL_VALIDATION_FAILED' },
    );
    mockGraphqlRequest
      .mockRejectedValueOnce(validation)
      .mockRejectedValueOnce(validation)
      .mockResolvedValueOnce({ resendVerificationEmail: true });

    const result = await resendVerificationEmailDetailed();

    expect(result.success).toBe(true);
    expect(mockGraphqlRequest).toHaveBeenCalledTimes(3);
    expect(mockGraphqlRequest.mock.calls[2][0].query).toContain(
      '{ resendVerificationEmail }',
    );
  });
});
