import { clearToasts, dismissToast, getToasts, pushToast, subscribeToasts } from './toastStore';

describe('toastStore (C16)', () => {
  afterEach(() => clearToasts());

  it('publica y notifica suscriptores', () => {
    const seen: string[][] = [];
    const unsub = subscribeToasts((items) => seen.push(items.map((i) => i.message)));
    pushToast('Hola', { tone: 'info' });
    expect(getToasts()).toHaveLength(1);
    expect(getToasts()[0]?.message).toBe('Hola');
    expect(seen.at(-1)).toEqual(['Hola']);
    unsub();
  });

  it('ignora mensajes vacíos y permite dismiss', () => {
    expect(pushToast('   ')).toBe('');
    const id = pushToast('Error', { tone: 'error' });
    dismissToast(id);
    expect(getToasts()).toHaveLength(0);
  });

  it('evita spam del mismo mensaje consecutivo', () => {
    pushToast('mismo');
    pushToast('mismo');
    expect(getToasts()).toHaveLength(1);
  });
});
