/**
 * Cliente GraphQL (03 §5.6 `graphqlClient.ts`) sobre `apiRequest` (`paths[po[9]]` o `/api/graphql`)
 * y mutaciones opacas `{ e: { p, k } }` con nombre resuelto en `meta.ops[]`.
 */

import { unwrapOpaqueW0, wrapOpaqueW0 } from '../security/crypto/w0';
import { secureStorage } from '../security/secureStorage';
import { apiErrorFromGraphql, apiErrorFromHttp, createApiError } from './errors';
import type { GraphqlResponse, OpaqueOperationKind } from './graphql';
import { apiRequest, handleSessionUnauthorized, tryRefreshSessionJwt } from './httpClient';
import { getOpaqueOpName } from './metaStore';

/**
 * Tipo GraphQL del envelope opaco. La guía 03 usa `OpaqueEnvelopeInput!`, pero el despachador
 * (probado contra el servidor real) y su schema usan `OpaqueEnvelope!`: se usa este último.
 */
export const OPAQUE_ENVELOPE_INPUT_TYPE = 'OpaqueEnvelope';

const GRAPHQL_NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

export interface GraphqlRequestOptions<V> {
  query: string;
  variables?: V;
  operationName?: string;
  /** Por defecto `true`. */
  withAuth?: boolean;
  withHumanPass?: boolean;
  timeoutMs?: number;
  /** Igual que en `apiRequest`: no limpia sesión ante UNAUTHENTICATED. */
  suppressUnauthorizedHandler?: boolean;
  /** Igual que en `apiRequest`: nunca reenvía la operación automáticamente. */
  noAutoRetry?: boolean;
}

export async function graphqlRequest<TData, V = Record<string, unknown>>(
  opts: GraphqlRequestOptions<V>,
): Promise<TData> {
  const withAuth = opts.withAuth ?? true;
  let jwtRefreshRetried = false;

  for (;;) {
    const res = await apiRequest({
      method: 'POST',
      pathKind: 'graphql',
      body: JSON.stringify({
        ...(opts.operationName ? { operationName: opts.operationName } : {}),
        query: opts.query,
        variables: opts.variables ?? {},
      }),
      withAuth,
      withDevicePass: true,
      withHumanPass: opts.withHumanPass ?? false,
      timeoutMs: opts.timeoutMs,
      suppressUnauthorizedHandler: opts.suppressUnauthorizedHandler,
      noAutoRetry: opts.noAutoRetry,
    });

    const json = (typeof res.body === 'object' && res.body !== null ? res.body : {}) as GraphqlResponse<TData>;
    const first = json.errors?.[0];
    if (first) {
      const err = apiErrorFromGraphql(first, res.ok ? undefined : res.status);
      // GraphQL responde UNAUTHENTICATED con HTTP 200: mismo trato que un 401 (que
      // apiRequest ya gestiona). Solo si se envió un JWT: un anónimo no tiene sesión que cerrar.
      if (
        err.code === 'UNAUTHENTICATED' &&
        withAuth &&
        !opts.suppressUnauthorizedHandler &&
        (await secureStorage.getJwt())
      ) {
        if (!jwtRefreshRetried) {
          jwtRefreshRetried = true;
          if (await tryRefreshSessionJwt()) {
            if (!opts.noAutoRetry) continue;
            throw createApiError('UNAUTHENTICATED', 'La sesión se renovó: vuelve a intentarlo.', {
              httpStatus: err.httpStatus,
              action: 'none',
            });
          }
        }
        await handleSessionUnauthorized();
      }
      throw err;
    }
    if (!res.ok) {
      throw apiErrorFromHttp({ status: res.status, body: res.body, retryAfter: res.headers.get('retry-after') });
    }
    if (json.data === undefined || json.data === null) {
      throw createApiError('UNKNOWN', 'Respuesta GraphQL vacía', { httpStatus: res.status });
    }
    return json.data;
  }
}

export interface OpaqueMutationOptions<P> {
  kind: OpaqueOperationKind;
  payload: P;
  /** Clave w0: `svgCaptchaId` (login/registro) o `humanPass` (addToCart/createOrder). */
  key: string;
  withAuth: boolean;
  withHumanPass: boolean;
}

/** Cifra `payload` con w0, ejecuta `ops[i](e: { p, k })` y descifra el `{ p }` de respuesta. */
export async function opaqueMutation<P, R>(opts: OpaqueMutationOptions<P>): Promise<R> {
  const opName = await getOpaqueOpName(opts.kind);
  if (!GRAPHQL_NAME_RE.test(opName)) {
    throw createApiError('UNKNOWN', `Nombre de operación opaca inválido en meta (${opts.kind})`);
  }
  const p = wrapOpaqueW0(JSON.stringify(opts.payload), opts.key);
  const query = `mutation Opaque($e: ${OPAQUE_ENVELOPE_INPUT_TYPE}!) { res: ${opName}(e: $e) { p } }`;
  const data = await graphqlRequest<{ res: { p?: unknown } | null }>({
    query,
    operationName: 'Opaque',
    variables: { e: { p, k: opts.key } },
    withAuth: opts.withAuth,
    withHumanPass: opts.withHumanPass,
  });
  const encrypted = data.res?.p;
  if (typeof encrypted !== 'string' || !encrypted) {
    throw createApiError('UNKNOWN', 'La mutación opaca no devolvió `p`');
  }
  return JSON.parse(unwrapOpaqueW0(encrypted, opts.key)) as R;
}
