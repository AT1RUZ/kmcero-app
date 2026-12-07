import {
  consumeSseBuffer,
  decideSseReconnect,
  nextSseBackoffMs,
  resetSseBackoffMs,
  SSE_BACKOFF_INITIAL_MS,
  SSE_BACKOFF_MAX_MS,
  SSE_RETRY_AFTER_MAX_MS,
} from './sseReconnect';

describe('decideSseReconnect (status del stream)', () => {
  it('401 → flujo unauthorized, nunca reconexión directa', () => {
    expect(decideSseReconnect(401, SSE_BACKOFF_INITIAL_MS)).toEqual({ action: 'unauthorized' });
  });

  it.each([403, 429, 0, 500, 200])('%i → backoff exponencial real (no se queda en 2 s)', (status) => {
    let backoff = SSE_BACKOFF_INITIAL_MS;
    const delays: number[] = [];
    for (let i = 0; i < 6; i++) {
      const d = decideSseReconnect(status, backoff);
      if (d.action !== 'reconnect') throw new Error('esperaba reconnect');
      delays.push(d.delayMs);
      backoff = d.nextBackoffMs;
    }
    expect(delays).toEqual([2_000, 4_000, 8_000, 16_000, 30_000, 30_000]);
  });

  it('429 respeta Retry-After (con techo)', () => {
    const d = decideSseReconnect(429, SSE_BACKOFF_INITIAL_MS, 60);
    expect(d).toMatchObject({ action: 'reconnect', delayMs: 60_000 });
    const capped = decideSseReconnect(429, SSE_BACKOFF_INITIAL_MS, 3_600);
    expect(capped).toMatchObject({ action: 'reconnect', delayMs: SSE_RETRY_AFTER_MAX_MS });
  });

  it('403 ignora Retry-After y usa el backoff acumulado', () => {
    const d = decideSseReconnect(403, 16_000, 600);
    expect(d).toEqual({ action: 'reconnect', delayMs: 16_000, nextBackoffMs: SSE_BACKOFF_MAX_MS });
  });
});

describe('sseReconnect', () => {
  it('reinicia backoff al valor inicial', () => {
    expect(resetSseBackoffMs()).toBe(SSE_BACKOFF_INITIAL_MS);
  });

  it('duplica backoff hasta el máximo', () => {
    expect(nextSseBackoffMs(2_000)).toBe(4_000);
    expect(nextSseBackoffMs(16_000)).toBe(SSE_BACKOFF_MAX_MS);
    expect(nextSseBackoffMs(SSE_BACKOFF_MAX_MS)).toBe(SSE_BACKOFF_MAX_MS);
  });

  it('parsea eventos SSE y deja resto incompleto', () => {
    const { events, rest } = consumeSseBuffer(
      'id: 1\nevent: ORDER_UPDATED\ndata: {"id":"1","title":"Pago"}\n\nid: 2\ndata: {"partial',
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      id: '1',
      event: 'ORDER_UPDATED',
      data: '{"id":"1","title":"Pago"}',
    });
    expect(rest).toBe('id: 2\ndata: {"partial');
  });

  it('ignora pings y bloques vacíos', () => {
    const { events, rest } = consumeSseBuffer(': ping\n\n\n\ndata: {"ok":true}\n\n');
    expect(events).toEqual([{ id: '', event: 'message', data: '{"ok":true}' }]);
    expect(rest).toBe('');
  });
});
