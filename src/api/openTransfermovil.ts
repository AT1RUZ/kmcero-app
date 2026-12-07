/**
 * Abre Transfermóvil en Android con el payload de pago.
 * `Linking.openURL('intent://...')` suele fallar en RN/Expo; preferimos
 * `expo-intent-launcher` hacia el package oficial + fallback web.
 *
 * Prueba en dispositivo físico (no emulador sin TM):
 * 1. Completar checkout hasta ver QR.
 * 2. Pulsar «Abrir Transfermóvil».
 * 3. Debe abrirse `cu.etecsa.cubacel.tr.tm` con el texto del pago, o el sitio web.
 */

import { Linking, Platform } from 'react-native';

import {
  TRANSFERMOVIL_ANDROID_PACKAGE,
  TRANSFERMOVIL_FALLBACK_URL,
  buildTransfermovilAndroidIntent,
} from './jobPoll';

export type OpenTransfermovilResult = 'launched' | 'fallback' | 'unsupported';

async function openFallbackWeb(): Promise<OpenTransfermovilResult> {
  const ok = await Linking.openURL(TRANSFERMOVIL_FALLBACK_URL).then(
    () => true,
    () => false,
  );
  return ok ? 'fallback' : 'unsupported';
}

export async function openTransfermovilWithPayload(paymentText: string): Promise<OpenTransfermovilResult> {
  const payload = paymentText.trim();
  if (!payload) return 'unsupported';

  if (Platform.OS !== 'android') {
    return openFallbackWeb();
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const IntentLauncher = require('expo-intent-launcher') as typeof import('expo-intent-launcher');
    await IntentLauncher.startActivityAsync('android.intent.action.SEND', {
      type: 'text/plain',
      packageName: TRANSFERMOVIL_ANDROID_PACKAGE,
      extra: {
        'android.intent.extra.TEXT': payload,
      },
    });
    return 'launched';
  } catch {
    // Sin módulo nativo / TM no instalada: probar URI intent y luego web.
  }

  const intentUri = buildTransfermovilAndroidIntent(payload);
  const intentOk = await Linking.openURL(intentUri).then(
    () => true,
    () => false,
  );
  if (intentOk) return 'launched';
  return openFallbackWeb();
}
