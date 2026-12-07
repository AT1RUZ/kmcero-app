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

import {
  AltchaError,
  asAltchaChallenge,
  detectAltchaV2Mode,
  solveAltcha,
  type AltchaProgress,
  type AltchaSolvableChallenge,
} from '../security/crypto/altcha';
import { getPbkdf2Backend, recommendedAltchaYieldEvery } from '../security/crypto/pbkdf2Fast';
import { unwrapOpaqueW0, wrapOpaqueW0 } from '../security/crypto/w0';
import { isJwtExpiring, secureStorage } from '../security/secureStorage';
import { diag, diagErrorFields } from '../telemetry/logger';
import { ensureFreshDevicePass, isDevicePassExpiring } from './attest';
import type { ClientPathKind } from './endpoints';
import { ApiError, apiErrorFromHttp, createApiError } from './errors';
import { opaqueMutation } from './graphqlClient';
import { apiRequest, apiRequestJson } from './httpClient';
import {
  pollTransfermovilUntilSettled,
  waitCartReservationJob as waitCartJobLoop,
  type TransfermovilPollOutcome,
} from './jobPoll';
import { invalidateMeta } from './metaStore';
import { fetchCartReservationJob } from './shop';
import type {
  AddToCartPayload,
  AddToCartResult,
  CartReservationJob,
  ClientPayRequest,
  ClientPayResponse,
  CreateOrderPayload,
  ItemDeliveryMethod,
  Order,
  PurchaseIntentRequest,
  PurchaseIntentResponse,
  TransfermovilLocalStatus,
  TransfermovilPaySessionResponse,
  TransfermovilStatusResponse,
} from './types';

/** Margen para considerar vencido `x-cs` antes de enviarlo. */
export const HUMAN_PASS_MARGIN_MS = 15_000;

/**
 * Tope PoW ALTCHA. Con crypto nativo/node suele resolverse en <2s (cost≈800, counter~80).
 * El fallback JS puro en Hermes sigue siendo lento (~400ms/intento); 150s deja margen.
 */
export const ALTCHA_SOLVE_TIMEOUT_MS = 150_000;

/** Tope del flujo completo addToCart + cola (debe caber el PoW + red + job). */
export const CART_FLOW_TIMEOUT_MS = 210_000;

export type AddToCartStep = 'start' | 'pi' | 'sync' | 'cx' | 'mutate' | 'job';

export type AltchaSolveProgress = AltchaProgress;

/** Devuelve `x-cs` vigente o lanza HUMAN_PASS_REQUIRED (la UI debe pedir captcha + renovar). */
export async function requireHumanPass(): Promise<string> {
  const hp = await secureStorage.getHumanPass();
  if (!hp || isJwtExpiring(hp, HUMAN_PASS_MARGIN_MS)) {
    throw createApiError('HUMAN_PASS_REQUIRED', 'Es necesario renovar la verificación humana (x-cs).');
  }
  return hp;
}

async function withDeadline<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          reject(createApiError('NETWORK_ERROR', message));
        }, ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function challengeDiagMeta(challenge: AltchaSolvableChallenge): Record<string, unknown> {
  if ('parameters' in challenge) {
    const p = challenge.parameters;
    return {
      format: 'v2',
      mode: detectAltchaV2Mode(p),
      cost: p.cost,
      keyPrefixLen: typeof p.keyPrefix === 'string' ? p.keyPrefix.length : 0,
      counterHint: p.counter ?? null,
    };
  }
  return {
    format: 'flat',
    algorithm: challenge.algorithm,
    maxnumber: challenge.maxnumber ?? 100_000,
  };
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
  requestOpts?: { timeoutMs?: number; maxRetries?: number; noAutoRetry?: boolean; onDispatch?: () => void },
): Promise<T> {
  const hp = await requireHumanPass();
  const res = await apiRequest({
    method,
    pathKind,
    body: plainBody === undefined ? undefined : JSON.stringify({ p: wrapOpaqueW0(JSON.stringify(plainBody), hp) }),
    withAuth: true,
    withDevicePass: true,
    withHumanPass: true,
    timeoutMs: requestOpts?.timeoutMs,
    maxRetries: requestOpts?.maxRetries,
    noAutoRetry: requestOpts?.noAutoRetry,
    onDispatch: requestOpts?.onDispatch,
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
export async function solveAltchaChallenge(
  challenge: AltchaSolvableChallenge,
  humanPass: string,
  opts?: {
    maxTimeMs?: number;
    signal?: AbortSignal;
    onProgress?: (progress: AltchaSolveProgress) => void;
  },
): Promise<string> {
  const backend = getPbkdf2Backend();
  const meta = { ...challengeDiagMeta(challenge), pbkdf2Backend: backend };
  diag('altcha', 'solve start', meta);
  try {
    const yieldEvery = recommendedAltchaYieldEvery();
    const solution = await solveAltcha(challenge, {
      maxTimeMs: opts?.maxTimeMs ?? ALTCHA_SOLVE_TIMEOUT_MS,
      signal: opts?.signal,
      yieldEvery,
      progressEvery: Math.max(5, yieldEvery),
      onProgress: (p) => {
        if (p.attempts === 1 || p.attempts % 25 === 0) {
          diag('altcha', 'solve progress', {
            cost: p.cost,
            format: p.format,
            mode: p.mode ?? null,
            pbkdf2Backend: backend,
            attempts: p.attempts,
            elapsedMs: p.elapsedMs,
          });
        }
        opts?.onProgress?.(p);
      },
    });
    diag('altcha', 'solve OK', {
      ...meta,
      elapsedMs: solution.timeMs,
      attempts: solution.attempts,
      counter: solution.counter,
      mode: solution.mode ?? null,
      msPerAttempt:
        solution.attempts > 0 ? Math.round((solution.timeMs / solution.attempts) * 10) / 10 : null,
    });
    return wrapOpaqueW0(solution.payloadB64, humanPass);
  } catch (err) {
    diag('altcha', 'solve FAIL', { ...meta, ...diagErrorFields(err) });
    if (err instanceof AltchaError) {
      if (err.code === 'timeout' || err.code === 'aborted') {
        throw createApiError('NETWORK_ERROR', err.message);
      }
      throw createApiError('CLIENT_OUT_OF_SYNC', err.message);
    }
    throw err;
  }
}

const spentCx = new Set<string>();

/** Marca `cx` como usado; lanza si ya se había enviado (nunca reutilizar un `cx`). */
export function consumeCx(cx: string): string {
  if (spentCx.has(cx)) throw createApiError('CLIENT_OUT_OF_SYNC', 'cx ya utilizado: genera uno nuevo');
  spentCx.add(cx);
  return cx;
}

/** Obtiene un `cx` nuevo (GET sync + PoW). */
export async function obtainCx(opts?: {
  signal?: AbortSignal;
  onAltchaProgress?: (progress: AltchaSolveProgress) => void;
}): Promise<string> {
  const challenge = await fetchSyncChallenge();
  const meta = challengeDiagMeta(challenge);
  diag('cart', 'step sync OK', meta);
  return solveAltchaChallenge(challenge, await requireHumanPass(), {
    maxTimeMs: ALTCHA_SOLVE_TIMEOUT_MS,
    signal: opts?.signal,
    onProgress: opts?.onAltchaProgress,
  });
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

export type AddToCartFlowOpts = {
  signal?: AbortSignal;
  onStep?: (step: AddToCartStep) => void;
  onAltchaProgress?: (progress: AltchaSolveProgress) => void;
};

/** purchase-intent -> sync/ALTCHA -> `ops[2]` con `cx` nuevo y `pi` si el servidor lo exige. */
export function addToCart(input: AddToCartInput, opts?: AddToCartFlowOpts): Promise<AddToCartResult> {
  const notify = (step: AddToCartStep) => {
    opts?.onStep?.(step);
  };
  return withStepUpRetry(async () => {
    if (opts?.signal?.aborted) {
      throw createApiError('UNKNOWN', 'Operación cancelada');
    }
    // pi y sync/cx son independientes (cx one-shot al mutate). En paralelo se solapa RTT de red.
    // No prefetch antes del tap: sync/cx se gastarían si el usuario no confirma.
    notify('pi');
    diag('cart', 'step pi');
    notify('sync');
    diag('cart', 'step sync');
    notify('cx');
    diag('cart', 'step cx');
    const [intent, cxRaw] = await Promise.all([
      requestPurchaseIntent(input),
      obtainCx({ signal: opts?.signal, onAltchaProgress: opts?.onAltchaProgress }),
    ]);
    diag('cart', 'step pi OK', { needed: Boolean(intent.needed), hasPi: Boolean(intent.pi) });
    const cx = consumeCx(cxRaw);
    diag('cart', 'step cx OK', { cxLen: cx.length });
    notify('mutate');
    diag('cart', 'step mutate');
    const payload: AddToCartPayload = {
      productId: input.productId,
      quantity: input.quantity,
      cx,
      ...(intent.needed && intent.pi ? { pi: intent.pi } : {}),
    };
    const result = await opaqueMutation<AddToCartPayload, AddToCartResult>({
      kind: 'addToCart',
      payload,
      key: await requireHumanPass(),
      withAuth: true,
      withHumanPass: true,
    });
    const cartRaw =
      result.cart && typeof result.cart === 'object'
        ? (result.cart as Record<string, unknown>)
        : {};
    const cartItems = Array.isArray(cartRaw.items)
      ? cartRaw.items
      : Array.isArray(cartRaw.cartItems)
        ? cartRaw.cartItems
        : Array.isArray(cartRaw.lines)
          ? cartRaw.lines
          : [];
    diag('cart', 'step mutate OK', {
      hasJob: Boolean(result.job?.id),
      quantityCapped: Boolean(result.quantityCapped),
      reqQuantity: input.quantity,
      itemsLen: cartItems.length,
      itemCount: typeof cartRaw.itemCount === 'number' ? cartRaw.itemCount : null,
      hasCartId: typeof cartRaw.id === 'string' && cartRaw.id.length > 0,
      cartKeys: Object.keys(cartRaw).slice(0, 12),
    });
    return result;
  });
}

/** Poll GraphQL `cartReservationJob` hasta COMPLETED/FAILED (o timeout). */
export function waitCartReservationJob(
  jobId: string,
  opts?: { signal?: AbortSignal; intervalMs?: number; maxAttempts?: number },
): Promise<CartReservationJob> {
  return waitCartJobLoop(jobId, {
    fetchJob: fetchCartReservationJob,
    signal: opts?.signal,
    intervalMs: opts?.intervalMs,
    maxAttempts: opts?.maxAttempts,
  });
}

export type AddToCartAndWaitResult = AddToCartResult & {
  /** Job final si hubo cola; `null` si la mutación respondió sin encolar. */
  reservationJob: CartReservationJob | null;
  queued: boolean;
};

/**
 * Flujo oficial completo: step-up + `ops[2]` y, si `job != null`, espera la cola.
 * Nunca salta sync/ALTCHA/`cx`/`pi`.
 * Tiene tope de tiempo para no dejar el spinner de la UI colgado.
 */
export async function addToCartAndWait(
  input: AddToCartInput,
  opts?: AddToCartFlowOpts,
): Promise<AddToCartAndWaitResult> {
  const run = async (): Promise<AddToCartAndWaitResult> => {
    opts?.onStep?.('start');
    diag('cart', 'start', {
      productIdLen: input.productId.length,
      quantity: input.quantity,
    });
    try {
      const result = await addToCart(input, opts);
      if (result.job?.id) {
        opts?.onStep?.('job');
        diag('cart', 'step job', { jobIdLen: result.job.id.length });
        const reservationJob = await waitCartReservationJob(result.job.id, { signal: opts?.signal });
        diag('cart', 'OK', { queued: true, jobStatus: reservationJob.status });
        return { ...result, reservationJob, queued: true };
      }
      diag('cart', 'OK', { queued: false });
      return { ...result, reservationJob: null, queued: false };
    } catch (err) {
      diag('cart', 'FAIL', diagErrorFields(err));
      throw err;
    }
  };

  try {
    return await withDeadline(
      run(),
      CART_FLOW_TIMEOUT_MS,
      'Tiempo de espera agotado al añadir al carrito.',
    );
  } catch (err) {
    if (
      err instanceof ApiError &&
      err.code === 'NETWORK_ERROR' &&
      err.message.includes('Tiempo de espera agotado al añadir')
    ) {
      diag('cart', 'FAIL', { code: 'NETWORK_ERROR', status: undefined, message: err.message, reason: 'flow_timeout' });
    }
    throw err;
  }
}

export interface PayTransfermovilInput {
  phone: string;
  shippingAddressId: string;
  itemDeliveryMethods: ItemDeliveryMethod[];
  /** Para reanudar tras 503 `needsTmRegister` (siempre con `cx` nuevo). */
  resumeOrderNumber?: string | null;
}

/** Tiempo durante el que un POST pay sin respuesta bloquea un POST nuevo no confirmado. */
export const UNCERTAIN_PAY_TTL_MS = 30 * 60_000;

export type UncertainTransfermovilPay = {
  at: number;
  /** `orderNumber` conocido (503 previo) con el que retomar vía `pay-session`. */
  resumeOrderNumber: string | null;
};

let uncertainPay: UncertainTransfermovilPay | null = null;

function setUncertainPay(next: UncertainTransfermovilPay | null): void {
  uncertainPay = next;
  void Promise.resolve(secureStorage.setUncertainPay(next)).catch(() => undefined);
}

export function getUncertainTransfermovilPay(now = Date.now()): UncertainTransfermovilPay | null {
  if (uncertainPay && now - uncertainPay.at > UNCERTAIN_PAY_TTL_MS) setUncertainPay(null);
  return uncertainPay;
}

export function clearUncertainTransfermovilPay(): void {
  setUncertainPay(null);
}

/** Recupera al arrancar un pago incierto de una sesión anterior de la app (no pisa uno en memoria). */
export async function hydrateUncertainTransfermovilPay(now = Date.now()): Promise<void> {
  if (uncertainPay) return;
  const stored = await secureStorage
    .getUncertainPay<Partial<UncertainTransfermovilPay>>()
    .catch(() => null);
  if (!stored || typeof stored.at !== 'number' || !Number.isFinite(stored.at)) return;
  uncertainPay = {
    at: stored.at,
    resumeOrderNumber: typeof stored.resumeOrderNumber === 'string' ? stored.resumeOrderNumber : null,
  };
  getUncertainTransfermovilPay(now);
}

/**
 * ¿El POST pay pudo procesarse sin que sepamos el resultado?
 * - Red/timeout / sin status / 2xx ilegible → sí.
 * - 502/504 del proxy tras enviar: el backend pudo crear el pedido → sí (PAY_OUTCOME_UNKNOWN).
 * - Otros 4xx/5xx con cuerpo (p. ej. 400, 403 CLIENT_OUT_OF_SYNC, 503 needsTmRegister) → no:
 *   son respuestas definitivas del servidor (el 503 TM se mapea aparte a TM_REGISTER_PENDING).
 */
export function isUncertainPayFailure(err: unknown): boolean {
  if (!(err instanceof ApiError)) return true;
  if (err.code === 'NETWORK_ERROR') return true;
  const status = err.httpStatus;
  if (status === undefined) return true;
  if (status === 502 || status === 504) return true;
  return status >= 200 && status < 300;
}

const MAX_REMEMBERED_TM_ORDERS = 20;

/** Guarda orderNumbers TM iniciados (SecureStore) para retomar desde Mis pedidos. */
export async function rememberTmOrderNumber(orderNumber: string): Promise<void> {
  const trimmed = orderNumber.trim();
  if (!trimmed) return;
  const prev = await secureStorage.getTmOrderNumbers().catch(() => [] as string[]);
  const next = [trimmed, ...prev.filter((x) => x !== trimmed)].slice(0, MAX_REMEMBERED_TM_ORDERS);
  await secureStorage.setTmOrderNumbers(next);
}

export async function listRememberedTmOrderNumbers(): Promise<string[]> {
  return secureStorage.getTmOrderNumbers().catch(() => []);
}

export async function clearRememberedTmOrderNumber(orderNumber: string): Promise<void> {
  const prev = await secureStorage.getTmOrderNumbers().catch(() => [] as string[]);
  await secureStorage.setTmOrderNumbers(prev.filter((x) => x !== orderNumber));
}

/** `resumeOrderNumber` tras TM_REGISTER_PENDING: no se borra al cerrar el modal de checkout. */
export async function setPendingTmResumeOrder(orderNumber: string | null): Promise<void> {
  await secureStorage.setTmPendingResume(orderNumber);
}

export async function getPendingTmResumeOrder(): Promise<string | null> {
  return secureStorage.getTmPendingResume();
}

export type ActiveTmPaySession = {
  at: number;
  pay: ClientPayResponse;
};

/** Persiste el QR/payload activo por si Android mata la app durante Transfermóvil. */
export async function persistActiveTmPay(pay: ClientPayResponse): Promise<void> {
  if (pay.orderNumber) await rememberTmOrderNumber(pay.orderNumber);
  await secureStorage.setTmActivePay({ at: Date.now(), pay } satisfies ActiveTmPaySession);
}

export async function clearActiveTmPay(): Promise<void> {
  await secureStorage.setTmActivePay(null);
}

export async function hydrateActiveTmPay(now = Date.now()): Promise<ClientPayResponse | null> {
  const stored = await secureStorage.getTmActivePay<Partial<ActiveTmPaySession>>().catch(() => null);
  if (!stored || typeof stored.at !== 'number' || !stored.pay || typeof stored.pay !== 'object') {
    return null;
  }
  if (now - stored.at > UNCERTAIN_PAY_TTL_MS) {
    await clearActiveTmPay();
    return null;
  }
  const pay = stored.pay as ClientPayResponse;
  if (!pay.orderNumber) {
    await clearActiveTmPay();
    return null;
  }
  return pay;
}

/**
 * Checkout Transfermóvil + QR (`paths[po[3]]`).
 * Un solo POST pay (`noAutoRetry`): ni httpClient ni este módulo lo reenvían solos.
 * Si el POST queda sin respuesta (timeout/red/502/504) se lanza PAY_OUTCOME_UNKNOWN y los
 * siguientes intentos fallan igual hasta que la UI retome con `pay-session` o el usuario
 * confirme explícitamente (`confirmAfterUncertain`).
 * Ante `TM_REGISTER_PENDING`, rellamar con `resumeOrderNumber` y un `cx` nuevo.
 *
 * No usa `withStepUpRetry`: la guía 01 indica 403 CLIENT_OUT_OF_SYNC por cx/x-cs/x-dp
 * (en principio antes de crear el pedido), pero no auto-reintentamos el POST pay — la UI
 * pide confirmación al usuario para evitar un segundo pay si hubiera duda.
 */
export async function payTransfermovil(
  input: PayTransfermovilInput,
  opts?: { confirmAfterUncertain?: boolean },
): Promise<ClientPayResponse> {
  const pending = getUncertainTransfermovilPay();
  if (pending && !opts?.confirmAfterUncertain) {
    throw createApiError(
      'PAY_OUTCOME_UNKNOWN',
      'El pago anterior quedó sin respuesta y el pedido pudo crearse. Compruébalo antes de pagar de nuevo.',
      { orderNumber: pending.resumeOrderNumber ?? undefined },
    );
  }

  const cx = consumeCx(await obtainCx());
  const body: ClientPayRequest = {
    phone: input.phone,
    cx,
    metadata: {
      shippingAddressId: input.shippingAddressId,
      /** Obligatorio como string JSON (01 §2.2). */
      itemDeliveryMethods: JSON.stringify(input.itemDeliveryMethods),
    },
    resumeOrderNumber: input.resumeOrderNumber ?? null,
  };
  let dispatched = false;
  try {
    const res = await encryptedClientCall<ClientPayResponse>('pay', 'POST', body, {
      timeoutMs: 25_000,
      maxRetries: 0,
      noAutoRetry: true,
      onDispatch: () => {
        dispatched = true;
      },
    });
    clearUncertainTransfermovilPay();
    if (res.orderNumber) {
      await rememberTmOrderNumber(res.orderNumber);
      await setPendingTmResumeOrder(null);
      await persistActiveTmPay(res);
    }
    return res;
  } catch (err) {
    if (!dispatched) throw err;
    if (err instanceof ApiError && err.code === 'TM_REGISTER_PENDING' && err.orderNumber) {
      await rememberTmOrderNumber(err.orderNumber);
      await setPendingTmResumeOrder(err.orderNumber);
      throw err;
    }
    if (!isUncertainPayFailure(err)) {
      clearUncertainTransfermovilPay();
      throw err;
    }
    const resumeOrderNumber =
      (err instanceof ApiError && err.orderNumber) || input.resumeOrderNumber || null;
    if (resumeOrderNumber) await rememberTmOrderNumber(resumeOrderNumber);
    setUncertainPay({ at: Date.now(), resumeOrderNumber });
    throw createApiError(
      'PAY_OUTCOME_UNKNOWN',
      'No hubo respuesta del servidor al iniciar el pago. El pedido pudo crearse: no pagues de nuevo sin comprobarlo.',
      { orderNumber: resumeOrderNumber ?? undefined, cause: err },
    );
  }
}

export type ResumedTransfermovilPay = {
  pay: ClientPayResponse;
  paid: boolean;
  expired: boolean;
  expiresAt?: string | null;
};

/**
 * Retoma un pedido TM ya creado vía `GET pay-session` (sin POST pay nuevo; el servidor
 * re-registra en TM si faltaba). Si responde, el resultado deja de ser incierto.
 */
export async function resumeTransfermovilPaySession(orderNumber: string): Promise<ResumedTransfermovilPay> {
  const s = await fetchTransfermovilPaySession(orderNumber);
  clearUncertainTransfermovilPay();
  const pay: ClientPayResponse = {
    success: true,
    orderId: s.orderId,
    orderNumber: s.orderNumber || orderNumber,
    externalId: s.externalId ?? '',
    amount: s.amount,
    qrCode: s.qrCode ?? '',
    paymentPayload: s.paymentPayload,
    redirectUrl: '',
    resumed: true,
  };
  const paid = Boolean(s.paid);
  const expired = Boolean(s.expired);
  if (paid || expired) {
    await clearActiveTmPay();
    await setPendingTmResumeOrder(null);
    if (paid) await clearRememberedTmOrderNumber(pay.orderNumber);
  } else {
    await rememberTmOrderNumber(pay.orderNumber);
    await persistActiveTmPay(pay);
    await setPendingTmResumeOrder(null);
  }
  return { pay, paid, expired, expiresAt: s.expiresAt ?? null };
}

/** GET status TM (solo lectura BD). Pasa por `httpClient` (UA oficial + Bearer). */
export function fetchTransfermovilStatus(externalId: string): Promise<TransfermovilStatusResponse> {
  return apiRequestJson<TransfermovilStatusResponse>({
    method: 'GET',
    path: '/api/transfermovil/status',
    query: { externalId },
    withAuth: true,
    withDevicePass: false,
  });
}

/** Reanuda sesión de pago pendiente (incluye `paymentPayload` / QR). */
export function fetchTransfermovilPaySession(
  orderNumber: string,
): Promise<TransfermovilPaySessionResponse> {
  return apiRequestJson<TransfermovilPaySessionResponse>({
    method: 'GET',
    path: '/api/transfermovil/pay-session',
    query: { orderNumber },
    withAuth: true,
    withDevicePass: false,
  });
}

/**
 * Poll cancelable cada 3–5 s hasta PAID / expired.
 * No vuelve a llamar a `payTransfermovil`.
 */
export function waitTransfermovilPaid(
  orderNumber: string,
  opts?: {
    signal?: AbortSignal;
    intervalMs?: number;
    onTick?: (local: TransfermovilLocalStatus) => void;
  },
): Promise<
  Extract<TransfermovilPollOutcome, { kind: 'paid' | 'expired' | 'cancelled' | 'failed' }>
> {
  return pollTransfermovilUntilSettled({
    fetchStatus: () => fetchTransfermovilStatus(orderNumber),
    signal: opts?.signal,
    intervalMs: opts?.intervalMs,
    onTick: opts?.onTick,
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
