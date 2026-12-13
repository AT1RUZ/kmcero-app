import {
  clearConfirmDialog,
  dismissConfirmDialog,
  getConfirmDialog,
  showConfirmDialog,
  subscribeConfirmDialog,
} from './confirmStore';

describe('confirmStore', () => {
  afterEach(() => {
    clearConfirmDialog();
  });

  it('publica y limpia un diálogo', () => {
    const seen: Array<string | null> = [];
    const unsub = subscribeConfirmDialog((d) => {
      seen.push(d?.id ?? null);
    });

    const id = showConfirmDialog({
      title: 'T',
      message: 'M',
      confirmLabel: 'OK',
    });
    expect(getConfirmDialog()?.id).toBe(id);
    expect(getConfirmDialog()?.title).toBe('T');

    dismissConfirmDialog(id);
    expect(getConfirmDialog()).toBeNull();
    expect(seen.filter(Boolean).length).toBeGreaterThan(0);
    unsub();
  });

  it('sustituye el diálogo anterior', () => {
    showConfirmDialog({ title: 'A', message: '1', confirmLabel: 'OK' });
    const id2 = showConfirmDialog({ title: 'B', message: '2', confirmLabel: 'OK' });
    expect(getConfirmDialog()?.id).toBe(id2);
    expect(getConfirmDialog()?.title).toBe('B');
  });
});
