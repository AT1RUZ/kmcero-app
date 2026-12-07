/**
 * Helpers puros de reconexión SSE (backoff exponencial) — testeables sin XHR.
 */

export const SSE_BACKOFF_INITIAL_MS = 2_000;
export const SSE_BACKOFF_MAX_MS = 30_000;
export const SSE_BACKOFF_FACTOR = 2;

/** Siguiente delay de reconexión (clamp a max). */
export function nextSseBackoffMs(currentMs: number): number {
  const next = Math.max(SSE_BACKOFF_INITIAL_MS, currentMs) * SSE_BACKOFF_FACTOR;
  return Math.min(SSE_BACKOFF_MAX_MS, next);
}

/** Resetea al valor inicial tras recibir un evento SSE válido (no basta con abrir el stream). */
export function resetSseBackoffMs(): number {
  return SSE_BACKOFF_INITIAL_MS;
}

/** Techo para `Retry-After` de un 429/503 en el stream. */
export const SSE_RETRY_AFTER_MAX_MS = 5 * 60_000;

export type SseCloseDecision =
  /** 401: sesión rechazada → refresh (gated) o flujo unauthorized; no reconectar a ciegas. */
  | { action: 'unauthorized' }
  | { action: 'reconnect'; delayMs: number; nextBackoffMs: number };

/**
 * Qué hacer cuando el stream termina o falla, según el status HTTP del XHR
 * (0 = red/abort, 200 = el servidor cerró un stream válido).
 * El backoff crece en cada cierre y solo se resetea al recibir un evento válido.
 */
export function decideSseReconnect(
  status: number,
  currentBackoffMs: number,
  retryAfterSec?: number,
): SseCloseDecision {
  if (status === 401) return { action: 'unauthorized' };
  const base = Math.max(SSE_BACKOFF_INITIAL_MS, currentBackoffMs);
  const retryAfterMs =
    (status === 429 || status === 503) && retryAfterSec !== undefined
      ? Math.min(SSE_RETRY_AFTER_MAX_MS, retryAfterSec * 1000)
      : 0;
  return {
    action: 'reconnect',
    delayMs: Math.max(base, retryAfterMs),
    nextBackoffMs: nextSseBackoffMs(base),
  };
}

/**
 * Extrae bloques SSE completos (`\n\n`) de un buffer incremental.
 * Devuelve eventos parseados y el resto incompleto.
 */
export function consumeSseBuffer(buffer: string): {
  events: Array<{ id: string; event: string; data: string }>;
  rest: string;
} {
  const parts = buffer.split('\n\n');
  const rest = parts.pop() ?? '';
  const events: Array<{ id: string; event: string; data: string }> = [];

  for (const block of parts) {
    const trimmed = block.trim();
    if (!trimmed || trimmed.startsWith(':')) continue; // `: ping` / comentarios

    let id = '';
    let event = 'message';
    const dataLines: string[] = [];

    for (const line of block.split('\n')) {
      if (line.startsWith('id:')) id = line.slice(3).trim();
      else if (line.startsWith('event:')) event = line.slice(6).trim() || 'message';
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
    }

    const data = dataLines.join('\n');
    if (!data) continue;
    events.push({ id, event, data });
  }

  return { events, rest };
}
