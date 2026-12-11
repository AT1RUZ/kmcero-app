/**
 * OTA manual (P10.3): `expo-updates` checkForUpdateAsync / fetchUpdateAsync / reloadAsync.
 * `app.json` ya tiene `checkAutomatically: ON_LOAD`; este helper es el botón «Buscar actualizaciones».
 * En Expo Go / web / builds sin updates → `disabled` (fail-soft).
 */

import * as Updates from 'expo-updates';

export type OtaCheckResult =
  | { status: 'disabled' }
  | { status: 'up_to_date' }
  | { status: 'available'; fetched: boolean }
  | { status: 'error'; message: string };

/** Comprueba y, si hay update, la descarga. No recarga la app. */
export async function checkAndFetchOtaUpdate(): Promise<OtaCheckResult> {
  try {
    if (!Updates.isEnabled) return { status: 'disabled' };
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return { status: 'up_to_date' };
    await Updates.fetchUpdateAsync();
    return { status: 'available', fetched: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { status: 'error', message };
  }
}

/** Aplica el bundle OTA ya descargado (reinicia JS). */
export async function reloadAfterOtaUpdate(): Promise<void> {
  if (!Updates.isEnabled) return;
  await Updates.reloadAsync();
}
