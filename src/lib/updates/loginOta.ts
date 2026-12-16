import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { secureStorage } from '../../security/secureStorage';
import { applyAllPendingOtas, reloadAfterOtaUpdate } from './otaUpdates';

/** Only called after explicit authentication, never on hydration or foreground. */
export async function applyLoginOta(onBusy: (busy: boolean) => void): Promise<void> {
  if (Platform.OS === 'web') return;
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = async () => {
    const jwt = await secureStorage.getJwt();
    if (!jwt || controller.signal.aborted) return;
    const session = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, jwt);
    const previousRaw = await SecureStore.getItemAsync('kmcero.ota.login');
    let previousSession: string | null = null;
    try {
      const parsed = previousRaw ? (JSON.parse(previousRaw) as { session?: unknown }) : null;
      previousSession = typeof parsed?.session === 'string' ? parsed.session : null;
    } catch {
      previousSession = null;
    }
    if (controller.signal.aborted || previousSession === session) return;
    onBusy(true);
    const result = await applyAllPendingOtas({ signal: controller.signal });
    // La marca solo se escribe si el update se aplicó de verdad: ante red/timeout/
    // «ya al día» el próximo login vuelve a comprobar con la misma sesión.
    if (!controller.signal.aborted && result.applied) {
      await SecureStore.setItemAsync('kmcero.ota.login', JSON.stringify({ session, updateId: result.latestUpdateId }));
      if (!controller.signal.aborted) await reloadAfterOtaUpdate();
    }
  };
  try {
    await Promise.race([work().catch(() => undefined), new Promise<void>((resolve) => {
      timer = setTimeout(() => { controller.abort(); resolve(); }, 6000);
    })]);
  } finally {
    controller.abort(); if (timer) clearTimeout(timer); onBusy(false);
  }
}
