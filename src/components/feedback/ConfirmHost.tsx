/**
 * Host del diálogo de confirmación imperativo. Montar junto a `ToastHost`.
 */

import React, { useEffect, useState } from 'react';
import {
  dismissConfirmDialog,
  subscribeConfirmDialog,
  type ConfirmDialogState,
} from '../../lib/feedback/confirmStore';
import { AppConfirmDialog, type AppConfirmDialogProps } from './AppConfirmDialog';

export function ConfirmHost() {
  const [dialog, setDialog] = useState<ConfirmDialogState | null>(null);

  useEffect(() => subscribeConfirmDialog(setDialog), []);

  if (!dialog) return null;

  const id = dialog.id;

  return (
    <AppConfirmDialog
      visible
      title={dialog.title}
      message={dialog.message}
      confirmLabel={dialog.confirmLabel}
      cancelLabel={dialog.cancelLabel}
      destructive={dialog.destructive}
      icon={dialog.icon as AppConfirmDialogProps['icon']}
      testID={dialog.testID ?? 'app-confirm-dialog'}
      onCancel={() => {
        dismissConfirmDialog(id);
        dialog.onCancel?.();
      }}
      onConfirm={() => {
        dismissConfirmDialog(id);
        dialog.onConfirm?.();
      }}
    />
  );
}
