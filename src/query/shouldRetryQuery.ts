/**
 * Política de reintento de TanStack Query para errores de API.
 * Separado de `queryClient` para poder testear sin side-effects de NetInfo/AppState.
 */

import { ApiError } from '../api/errors';

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError) {
    if (
      error.code === 'UNAUTHENTICATED' ||
      error.code === 'ACCOUNT_BANNED' ||
      error.code === 'EMAIL_NOT_VERIFIED' ||
      error.code === 'RATE_LIMITED' ||
      error.code === 'NETWORK_ERROR' ||
      error.code === 'BAD_USER_INPUT' ||
      error.code === 'FORBIDDEN'
    ) {
      return false;
    }
    // Schema / validation GraphQL no se arregla reintentando (evita storm en myCart).
    if (
      error.serverCode === 'GRAPHQL_VALIDATION_FAILED' ||
      error.serverCode === 'GRAPHQL_PARSE_FAILED' ||
      /Cannot query field|Unknown (argument|type)|Syntax Error/i.test(error.message)
    ) {
      return false;
    }
    if (error.httpStatus === 400) {
      return false;
    }
  }
  return failureCount < 2;
}
