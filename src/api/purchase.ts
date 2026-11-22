/**
 * Step-up de compra (02 §3.2/§3.5, 01 §2.2/§2.6). Todo cuerpo y respuesta va cifrado con w0
 * usando `x-cs` (humanPass) como clave:
 *  - `GET paths[po[2]]` (sync) -> challenge ALTCHA -> `cx` = w0(solución, x-cs), de un solo uso;
 *  - `POST paths[po[4]]` (purchase-intent) -> `pi`;
 *  - `ops[2]` addToCart `{ productId, quantity, cx, pi? }`;
 *  - `POST paths[po[3]]` (pay Transfermóvil) con `metadata.itemDeliveryMethods` como string JSON;
 *  - `ops[3]` createOrder (pagos no Transfermóvil).
 * CLIENT_OUT_OF_SYNC: refrescar meta, re-atestar si `x-dp` vence, exigir renovación de `x-cs`
 * si venció y reintentar una vez con `pi`/`cx` nuevos (2.7).
 */

import { asAltchaChallenge, solveAltcha, type AltchaSolvableChallenge } from '../security/crypto/altcha';
import { unwrapOpaqueW0, wrapOpaqueW0 } from '../security/crypto/w0';
import { isJwtExpiring, secureStorage } from '../security/secureStorage';
import { ensureFreshDevicePass, isDevicePassExpiring } from './attest';
import type { ClientPathKind } from './endpoints';
import { ApiError, apiErrorFromHttp, createApiError } from './errors';
import { opaqueMutation } from './graphqlClient';
import { apiRequest } from './httpClient';
import { invalidateMeta } from './metaStore';
import type {
  AddToCartPayload,
  AddToCartResult,
  ClientPayRequest,
  ClientPayResponse,
  CreateOrderPayload,
  ItemDeliveryMethod,
  Order,
  PurchaseIntentRequest,
  PurchaseIntentResponse,
} from './types';

/** Margen para considerar vencido `x-cs` antes de enviarlo. */
export const HUMAN_PASS_MARGIN_MS = 15_000;

/** Devuelve `x-cs` vigente o lanza HUMAN_PASS_REQUIRED (la UI debe pedir captcha + renovar). */
export async function requireHumanPass(): Promise<string> {
  const hp = await secureStorage.getHumanPass();
  if (!hp || isJwtExpiring(hp, HUMAN_PASS_MARGIN_MS)) {
    throw createApiError('HUMAN_PASS_REQUIRED', 'Es necesario renovar la verificación humana (x-cs).');
  }
  return hp;
}

function encryptedPField(body: unknown): string | undefined {
  const p = typeof body === 'object' && body !== null ? (body as { p?: unknown }).p : undefined;
  return typeof p === 'string' && p ? p : undefined;
}

/**
 * Llama a un endpoint `/api/client/*` cifrado con `x-cs`. Los errores 400/503 llegan cifrados
 * y el 403 CLIENT_OUT_OF_SYNC en claro: ambos se descifran (si aplica) y se mapean a `ApiError`.
 */
async function encryptedClientCall<T>(
  pathKind: Extract<ClientPathKind, 'sync' | 'purchaseIntent' | 'pay'>,
  method: 'GET' | 'POST',
  plainBody?: unknown,
): Promise<T> {
  const hp = await requireHumanPass();
  const res = await apiRequest({
    method,
    pathKind,
    body: plainBody === undefined ? undefined : JSON.stringify({ p: wrapOpaqueW0(JSON.stringify(plainBody), hp) }),
    withAuth: true,
    withDevicePass: true,
    withHumanPass: true,
  });
  const p = encryptedPField(res.body);
  const decoded: unknown = p ? JSON.parse(unwrapOpaqueW0(p, hp)) : res.body;
  if (!res.ok) {
    throw apiErrorFromHttp({ status: res.status, body: decoded, retryAfter: res.headers.get('retry-after') });
  }
  if (!p) throw createApiError('UNKNOWN', 'Respuesta cifrada esperada (`p`) ausente', { httpStatus: res.status });
  return decoded as T;
}

/* ------------------------------------------------------------------ */
/* sync + ALTCHA -> cx                                                */
/* ------------------------------------------------------------------ */

export async function fetchSyncChallenge(): Promise<AltchaSolvableChallenge> {
  return asAltchaChallenge(await encryptedClientCall<unknown>('sync', 'GET'));
}

/** Resuelve un challenge ALTCHA y devuelve `cx` = w0(base64(solución), humanPass). */
export async function solveAltchaChallenge(challenge: AltchaSolvableChallenge, humanPass: string): Promise<string> {
  const solution = await solveAltcha(challenge);
  return wrapOpaqueW0(solution.payloadB64, humanPass);
}

const spentCx = new Set<string>();

/** Marca `cx` como usado; lanza si ya se había enviado (nunca reutilizar un `cx`). */
export function consumeCx(cx: string): string {
  if (spentCx.has(cx)) throw createApiError('CLIENT_OUT_OF_SYNC', 'cx ya utilizado: genera uno nuevo');
  spentCx.add(cx);
  return cx;
}

/** Obtiene un `cx` nuevo (GET sync + PoW). */
export async function obtainCx(): Promise<string> {
  const challenge = await fetchSyncChallenge();
  return solveAltchaChallenge(challenge, await requireHumanPass());
}

/* ------------------------------------------------------------------ */
/* Re-sincronización ante CLIENT_OUT_OF_SYNC                          */
/* ------------------------------------------------------------------ */

async function resyncAfterOutOfSync(): Promise<void> {
  invalidateMeta();
  if (isDevicePassExpiring(await secureStorage.getDevicePass())) await ensureFreshDevicePass(true);
  await requireHumanPass();
}

/** Ejecuta `op` y, si falla por CLIENT_OUT_OF_SYNC, re-sincroniza y reintenta una vez. */
export async function withStepUpRetry<T>(op: () => Promise<T>): Promise<T> {
  try {
    return await op();
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== 'CLIENT_OUT_OF_SYNC') throw err;
    await resyncAfterOutOfSync();
    return op();
  }
}

/* ------------------------------------------------------------------ */
/* purchase-intent, addToCart, pay, createOrder                       */
/* ------------------------------------------------------------------ */

export function requestPurchaseIntent(input: PurchaseIntentRequest): Promise<PurchaseIntentResponse> {
  return encryptedClientCall<PurchaseIntentResponse>('purchaseIntent', 'POST', {
    productId: input.productId,
    quantity: input.quantity,
  });
}

export interface AddToCartInput {
  productId: string;
  quantity: number;
}

/** purchase-intent -> sync/ALTCHA -> `ops[2]` con `cx` nuevo y `pi` si el servidor lo exige. */
export function addToCart(input: AddToCartInput): Promise<AddToCartResult> {
  return withStepUpRetry(async () => {
    const intent = await requestPurchaseIntent(input);
    const cx = consumeCx(await obtainCx());
    const payload: AddToCartPayload = {
      productId: input.productId,
      quantity: input.quantity,
      cx,
      ...(intent.needed && intent.pi ? { pi: intent.pi } : {}),
    };
    return opaqueMutation<AddToCartPayload, AddToCartResult>({
      kind: 'addToCart',
      payload,
      key: await requireHumanPass(),
      withAuth: true,
      withHumanPass: true,
    });
  });
}

export interface PayTransfermovilInput {
  phone: string;
  shippingAddressId: string;
  itemDeliveryMethods: ItemDeliveryMethod[];
  /** Para reanudar tras 503 `needsTmRegister` (siempre con `cx` nuevo). */
  resumeOrderNumber?: string | null;
}

/** Checkout Transfermóvil + QR (`paths[po[3]]`). */
export function payTransfermovil(input: PayTransfermovilInput): Promise<ClientPayResponse> {
  return withStepUpRetry(async () => {
    const cx = consumeCx(await obtainCx());
    const body: ClientPayRequest = {
      phone: input.phone,
      cx,
      metadata: {
        shippingAddressId: input.shippingAddressId,
        itemDeliveryMethods: JSON.stringify(input.itemDeliveryMethods),
      },
      resumeOrderNumber: input.resumeOrderNumber ?? null,
    };
    return encryptedClientCall<ClientPayResponse>('pay', 'POST', body);
  });
}

export type CreateOrderInput = Omit<CreateOrderPayload, 'cx'>;

/** `ops[3]` createOrder (efectivo/presencial/genérico; para Transfermóvil usar `payTransfermovil`). */
export function createOrder(input: CreateOrderInput): Promise<Order> {
  return withStepUpRetry(async () => {
    const cx = consumeCx(await obtainCx());
    return opaqueMutation<CreateOrderPayload, Order>({
      kind: 'createOrder',
      payload: { ...input, cx },
      key: await requireHumanPass(),
      withAuth: true,
      withHumanPass: true,
    });
  });
}
