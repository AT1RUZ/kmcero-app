/**
 * Cola ligera de toasts (pub/sub). `ToastHost` se suscribe; `showFeedback` publica.
 */

export type ToastTone = 'error' | 'info' | 'success';

export type ToastItem = {
  id: string;
  message: string;
  tone: ToastTone;
  durationMs: number;
};

type Listener = (items: ToastItem[]) => void;

const listeners = new Set<Listener>();
let items: ToastItem[] = [];
let seq = 0;

function emit(): void {
  const snapshot = items.slice();
  for (const fn of listeners) fn(snapshot);
}

export function getToasts(): ToastItem[] {
  return items.slice();
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener(items.slice());
  return () => {
    listeners.delete(listener);
  };
}

export type PushToastOptions = {
  tone?: ToastTone;
  durationMs?: number;
  id?: string;
};

export function pushToast(message: string, opts: PushToastOptions = {}): string {
  const trimmed = message.trim();
  if (!trimmed) return '';
  const id = opts.id ?? `toast-${++seq}`;
  const next: ToastItem = {
    id,
    message: trimmed,
    tone: opts.tone ?? 'info',
    durationMs: opts.durationMs ?? (opts.tone === 'error' ? 4500 : 3200),
  };
  // Sustituye toast con el mismo id; evita spam idéntico consecutivo.
  const withoutDup = items.filter((t) => t.id !== id && t.message !== next.message);
  items = [...withoutDup.slice(-2), next];
  emit();
  return id;
}

export function dismissToast(id: string): void {
  const next = items.filter((t) => t.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

export function clearToasts(): void {
  if (items.length === 0) return;
  items = [];
  emit();
}
