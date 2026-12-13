/**
 * Confirmación imperativa (pub/sub). `ConfirmHost` se suscribe; `showConfirmDialog` publica.
 * Un solo diálogo a la vez (sustituye Alerts nativos con acciones).
 */

export type ConfirmDialogRequest = {
  title: string;
  message: string;
  confirmLabel: string;
  /** Si se omite, usa cancel genérico. `null` oculta el botón secundario. */
  cancelLabel?: string | null;
  destructive?: boolean;
  /** Nombre Ionicons opcional junto al título. */
  icon?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  testID?: string;
};

export type ConfirmDialogState = ConfirmDialogRequest & {
  id: string;
};

type Listener = (current: ConfirmDialogState | null) => void;

const listeners = new Set<Listener>();
let current: ConfirmDialogState | null = null;
let seq = 0;

function emit(): void {
  const snapshot = current;
  for (const fn of listeners) fn(snapshot);
}

export function getConfirmDialog(): ConfirmDialogState | null {
  return current;
}

export function subscribeConfirmDialog(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}

export function showConfirmDialog(request: ConfirmDialogRequest): string {
  const id = `confirm-${++seq}`;
  current = { ...request, id };
  emit();
  return id;
}

export function dismissConfirmDialog(id?: string): void {
  if (!current) return;
  if (id && current.id !== id) return;
  current = null;
  emit();
}

export function clearConfirmDialog(): void {
  if (!current) return;
  current = null;
  emit();
}
