import {
  buildTransfermovilAndroidIntent,
  interpretTransfermovilStatus,
  isCartJobFailed,
  isCartJobSuccess,
  isCartJobTerminal,
  pollTransfermovilUntilSettled,
  waitCartReservationJob,
} from './jobPoll';
import type { CartReservationJob } from './types';
import { ApiError } from './errors';

describe('jobPoll cart reservation', () => {
  it('detecta estados terminales', () => {
    expect(isCartJobTerminal('COMPLETED')).toBe(true);
    expect(isCartJobTerminal('FAILED')).toBe(true);
    expect(isCartJobTerminal('CANCELLED')).toBe(true);
    expect(isCartJobTerminal('QUEUED')).toBe(false);
    expect(isCartJobSuccess('COMPLETED')).toBe(true);
    expect(isCartJobFailed('FAILED')).toBe(true);
    expect(isCartJobFailed('CANCELLED')).toBe(true);
  });

  it('espera hasta COMPLETED', async () => {
    const statuses = ['QUEUED', 'PROCESSING', 'COMPLETED'] as const;
    let i = 0;
    const job = await waitCartReservationJob('job-1', {
      intervalMs: 1,
      sleep: async () => undefined,
      fetchJob: async (id) => {
        const status = statuses[Math.min(i, statuses.length - 1)];
        i += 1;
        return { id, status } as CartReservationJob;
      },
    });
    expect(job.status).toBe('COMPLETED');
    expect(i).toBe(3);
  });

  it('lanza si FAILED', async () => {
    await expect(
      waitCartReservationJob('job-2', {
        intervalMs: 1,
        sleep: async () => undefined,
        fetchJob: async (id) =>
          ({ id, status: 'FAILED', errorMessage: 'Sin stock' }) as CartReservationJob,
      }),
    ).rejects.toMatchObject({ code: 'BAD_USER_INPUT', message: 'Sin stock' });
  });

  it('timeout tras maxAttempts', async () => {
    await expect(
      waitCartReservationJob('job-3', {
        intervalMs: 1,
        maxAttempts: 2,
        sleep: async () => undefined,
        fetchJob: async (id) => ({ id, status: 'QUEUED' }) as CartReservationJob,
      }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('respeta AbortSignal', async () => {
    const ac = new AbortController();
    ac.abort();
    await expect(
      waitCartReservationJob('job-4', {
        signal: ac.signal,
        fetchJob: async (id) => ({ id, status: 'QUEUED' }) as CartReservationJob,
      }),
    ).rejects.toMatchObject({ message: 'Operación cancelada' });
  });
});

describe('jobPoll transfermovil', () => {
  it('interpreta PAID / expired / cancelled / failed / pending', () => {
    expect(interpretTransfermovilStatus({ local: { paymentStatus: 'PAID' } }).kind).toBe('paid');
    expect(interpretTransfermovilStatus({ local: { expired: true } }).kind).toBe('expired');
    expect(interpretTransfermovilStatus({ local: { paymentStatus: 'EXPIRED' } }).kind).toBe('expired');
    expect(interpretTransfermovilStatus({ local: { paymentStatus: 'CANCELLED' } }).kind).toBe(
      'cancelled',
    );
    expect(interpretTransfermovilStatus({ local: { paymentStatus: 'FAILED' } }).kind).toBe('failed');
    expect(interpretTransfermovilStatus({ local: { paymentStatus: 'PENDING' } }).kind).toBe(
      'pending',
    );
    expect(interpretTransfermovilStatus({}).kind).toBe('error');
  });

  it('poll hasta PAID y se puede cancelar', async () => {
    let n = 0;
    const paid = await pollTransfermovilUntilSettled({
      intervalMs: 1,
      sleep: async () => undefined,
      fetchStatus: async () => {
        n += 1;
        if (n < 2) return { local: { paymentStatus: 'PENDING' } };
        return { local: { paymentStatus: 'PAID', orderNumber: 'KM-1' } };
      },
    });
    expect(paid.kind).toBe('paid');
    expect(n).toBe(2);

    const ac = new AbortController();
    const p = pollTransfermovilUntilSettled({
      intervalMs: 5,
      sleep: async (ms) => {
        await new Promise((r) => setTimeout(r, ms));
      },
      fetchStatus: async () => ({ local: { paymentStatus: 'PENDING' } }),
      signal: ac.signal,
    });
    ac.abort();
    await expect(p).rejects.toMatchObject({ message: 'Operación cancelada' });
  });

  it('arma intent Android Transfermóvil', () => {
    const url = buildTransfermovilAndroidIntent('{"id_transaccion":"1"}');
    expect(url).toContain('package=cu.etecsa.cubacel.tr.tm');
    expect(url).toContain(encodeURIComponent('{"id_transaccion":"1"}'));
  });
});
