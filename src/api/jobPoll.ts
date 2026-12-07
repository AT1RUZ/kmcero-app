/**
 * Helpers puros y bucles de espera para cola de reserva y estado Transfermóvil.
 * Separados de purchase.ts para poder testear sin red/crypto.
 */

import { createApiError, isUserFacingServerMessage } from './errors';
import type {
  CartReservationJob,
  CartReservationJobStatus,
  TransfermovilLocalStatus,
} from './types';

export const CART_JOB_POLL_INTERVAL_MS = 1_000;
export const CART_JOB_MAX_ATTEMPTS = 30;

export const TM_STATUS_POLL_INTERVAL_MS = 4_000;

/** Estados terminales de `cartReservationJob`. */
export const CART_JOB_TERMINAL: ReadonlySet<string> = new Set([
  'COMPLETED',
  'FAILED',
  'CANCELLED',
]);

export function isCartJobTerminal(status: string): boolean {
  return CART_JOB_TERMINAL.has(status);
}

export function isCartJobSuccess(status: string): boolean {
  return status === 'COMPLETED';
}

export function isCartJobFailed(status: string): boolean {
  return status === 'FAILED' || status === 'CANCELLED';
}

export type TransfermovilPollOutcome =
  | { kind: 'paid'; local: TransfermovilLocalStatus }
  | { kind: 'expired'; local: TransfermovilLocalStatus }
  | { kind: 'cancelled'; local: TransfermovilLocalStatus }
  | { kind: 'failed'; local: TransfermovilLocalStatus }
  | { kind: 'pending'; local: TransfermovilLocalStatus }
  | { kind: 'error'; message: string; local?: TransfermovilLocalStatus };

/** Interpreta la respuesta de `GET /api/transfermovil/status` (solo lectura). */
export function interpretTransfermovilStatus(
  body: { local?: TransfermovilLocalStatus | null; externalId?: string } | null | undefined,
): TransfermovilPollOutcome {
  const local = body?.local ?? undefined;
  if (!local) return { kind: 'error', message: 'Estado Transfermóvil vacío' };
  const pay = (local.paymentStatus ?? '').toUpperCase();
  if (pay === 'PAID' || pay === 'COMPLETED') return { kind: 'paid', local };
  if (pay === 'CANCELLED') return { kind: 'cancelled', local };
  if (pay === 'FAILED') return { kind: 'failed', local };
  if (pay === 'EXPIRED' || local.expired === true) return { kind: 'expired', local };
  return { kind: 'pending', local };
}

/** ¿Estado terminal que cierra el poll (pagado o no recuperable)? */
export function isTransfermovilPollTerminal(
  outcome: TransfermovilPollOutcome,
): outcome is Extract<
  TransfermovilPollOutcome,
  { kind: 'paid' | 'expired' | 'cancelled' | 'failed' }
> {
  return (
    outcome.kind === 'paid' ||
    outcome.kind === 'expired' ||
    outcome.kind === 'cancelled' ||
    outcome.kind === 'failed'
  );
}

export type WaitJobFetch = (id: string) => Promise<CartReservationJob>;

export type WaitJobOptions = {
  fetchJob: WaitJobFetch;
  intervalMs?: number;
  maxAttempts?: number;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
};

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createApiError('UNKNOWN', 'Operación cancelada');
  }
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Poll de `cartReservationJob` hasta COMPLETED / FAILED / CANCELLED o timeout.
 * No hace llamadas HTTP por sí mismo: recibe `fetchJob`.
 */
export async function waitCartReservationJob(
  jobId: string,
  opts: WaitJobOptions,
): Promise<CartReservationJob> {
  const intervalMs = opts.intervalMs ?? CART_JOB_POLL_INTERVAL_MS;
  const maxAttempts = opts.maxAttempts ?? CART_JOB_MAX_ATTEMPTS;
  const sleep = opts.sleep ?? defaultSleep;

  for (let i = 0; i < maxAttempts; i++) {
    assertNotAborted(opts.signal);
    if (i > 0) await sleep(intervalMs);
    assertNotAborted(opts.signal);

    const job = await opts.fetchJob(jobId);
    const status = String(job.status ?? '') as CartReservationJobStatus | string;
    if (isCartJobSuccess(status)) return job;
    if (isCartJobFailed(status)) {
      const serverMsg = typeof job.errorMessage === 'string' && job.errorMessage ? job.errorMessage : '';
      throw createApiError('BAD_USER_INPUT', serverMsg || 'Reserva fallida.', {
        userFacing: isUserFacingServerMessage(serverMsg || undefined),
      });
    }
  }
  throw createApiError('UNKNOWN', 'Tiempo de espera agotado en cola de reserva.');
}

export type PollTmFetch = () => Promise<{
  local?: TransfermovilLocalStatus | null;
  externalId?: string;
}>;

export type PollTmOptions = {
  fetchStatus: PollTmFetch;
  intervalMs?: number;
  sleep?: (ms: number) => Promise<void>;
  signal?: AbortSignal;
  /** Llamado en cada tick pending (p. ej. UI). */
  onTick?: (local: TransfermovilLocalStatus) => void;
};

/**
 * Poll cancelable de Transfermóvil hasta PAID / expired / cancelled / failed.
 * No reintenta POST pay: solo GET status.
 */
export async function pollTransfermovilUntilSettled(
  opts: PollTmOptions,
): Promise<
  Extract<TransfermovilPollOutcome, { kind: 'paid' | 'expired' | 'cancelled' | 'failed' }>
> {
  const intervalMs = opts.intervalMs ?? TM_STATUS_POLL_INTERVAL_MS;
  const sleep = opts.sleep ?? defaultSleep;

  for (;;) {
    assertNotAborted(opts.signal);
    try {
      const body = await opts.fetchStatus();
      const outcome = interpretTransfermovilStatus(body);
      if (isTransfermovilPollTerminal(outcome)) return outcome;
      if (outcome.kind === 'error') {
        // Fallo transitorio de forma: seguir pollando salvo abort.
      } else {
        opts.onTick?.(outcome.local);
      }
    } catch {
      // Ignorar fallo transitorio de red en polling (guía 04 §5.9).
    }
    assertNotAborted(opts.signal);
    await sleep(intervalMs);
  }
}

export const TRANSFERMOVIL_ANDROID_PACKAGE = 'cu.etecsa.cubacel.tr.tm';
export const TRANSFERMOVIL_FALLBACK_URL = 'https://www.transfermovil.cu';

/** Construye el intent Android documentado (fallback si no hay IntentLauncher). */
export function buildTransfermovilAndroidIntent(paymentText: string): string {
  return (
    `intent://send/#Intent;action=android.intent.action.SEND;` +
    `type=text/plain;package=${TRANSFERMOVIL_ANDROID_PACKAGE};` +
    `S.android.intent.extra.TEXT=${encodeURIComponent(paymentText)};end`
  );
}
