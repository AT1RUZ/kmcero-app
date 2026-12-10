import { createApiError } from '../api/errors';
import { shouldRetryQuery } from './shouldRetryQuery';

describe('shouldRetryQuery', () => {
  it('no reintenta errores de schema GraphQL (itemCount / validation)', () => {
    const err = createApiError('UNKNOWN', 'Cannot query field "itemCount" on type "Cart".', {
      httpStatus: 400,
      serverCode: 'GRAPHQL_VALIDATION_FAILED',
    });
    expect(shouldRetryQuery(0, err)).toBe(false);
  });

  it('no reintenta validation de CartReservationJob.position', () => {
    const err = createApiError(
      'UNKNOWN',
      'Cannot query field "position" on type "CartReservationJob".',
      { httpStatus: 400, serverCode: 'GRAPHQL_VALIDATION_FAILED' },
    );
    expect(shouldRetryQuery(0, err)).toBe(false);
  });

  it('no reintenta HTTP 400', () => {
    const err = createApiError('UNKNOWN', 'Bad request', { httpStatus: 400 });
    expect(shouldRetryQuery(0, err)).toBe(false);
  });

  it('sí reintenta errores transitorios desconocidos', () => {
    const err = createApiError('UNKNOWN', 'Temporary upstream glitch', { httpStatus: 502 });
    expect(shouldRetryQuery(0, err)).toBe(true);
    expect(shouldRetryQuery(2, err)).toBe(false);
  });
});
