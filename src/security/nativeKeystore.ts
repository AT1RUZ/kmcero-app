/**
 * Conecta PopSigner / AppKeyProvider al módulo nativo `kmcero-keystore` (04 §5.13).
 * Si no hay development/EAS build (Expo Go), deja los stubs: isAvailable()=false.
 */

import { KmceroKeystore } from 'kmcero-keystore';
import type { AppKeyProvider, AppSigningKeyInfo, BootstrapMacResult } from './appKey';
import { setAppKeyProvider } from './appKey';
import { setPopSigner } from './pop';
import { SecurityConfigError } from './securityConfig';

const DEV_BUILD_MSG =
  'Keystore EC P-256 no disponible: hace falta EAS / development build (no Expo Go). ' +
  'Compila con `eas build -p android --profile production` o `npx expo run:android`.';

function createNativeAppKeyProvider(): AppKeyProvider {
  return {
    isAvailable: () => KmceroKeystore.isNativeAvailable(),

    async ensureSigningKey(attestationChallenge?: string): Promise<AppSigningKeyInfo> {
      if (!KmceroKeystore.isNativeAvailable()) throw new Error(DEV_BUILD_MSG);
      return KmceroKeystore.ensureSigningKey(attestationChallenge ?? '');
    },

    async getAttestationChain(): Promise<string[]> {
      if (!KmceroKeystore.isNativeAvailable()) throw new Error(DEV_BUILD_MSG);
      return KmceroKeystore.getAttestationChain();
    },

    async signBase64Url(payload: Uint8Array): Promise<string> {
      if (!KmceroKeystore.isNativeAvailable()) throw new Error(DEV_BUILD_MSG);
      return KmceroKeystore.signBase64Url(payload);
    },

    async getSigningCertSha256Hex(): Promise<string> {
      if (!KmceroKeystore.isNativeAvailable()) throw new Error(DEV_BUILD_MSG);
      const hex = (await KmceroKeystore.getSigningCertSha256Hex()).toLowerCase().replace(/:/g, '');
      if (!/^[0-9a-f]{64}$/.test(hex)) {
        throw new Error(
          'getSigningCertSha256Hex: el módulo nativo no devolvió un SHA-256 de 64 hex ' +
            '(en iOS el stub de la guía aún no implementa el fingerprint real).',
        );
      }
      return hex;
    },

    pickBootstrapKid(serverKids: string[]): string {
      return KmceroKeystore.pickBootstrapKid(serverKids);
    },

    async computeBootstrapMac(kid: string, bootstrapCanonical: string): Promise<BootstrapMacResult> {
      if (!KmceroKeystore.isNativeAvailable()) throw new Error(DEV_BUILD_MSG);
      if (!KmceroKeystore.hasBootstrapHmacSecret()) {
        throw new SecurityConfigError(
          'KMCERO_BOOTSTRAP_HMAC',
          'Falta KMCERO_BOOTSTRAP_HMAC en el binario nativo (EAS Secret / env de build, sin EXPO_PUBLIC). Rebuild con el secreto.',
        );
      }
      return KmceroKeystore.computeBootstrapMac([kid], bootstrapCanonical);
    },

    async computeLegacyAppHmacHex(message: string): Promise<string> {
      if (!KmceroKeystore.isNativeAvailable()) throw new Error(DEV_BUILD_MSG);
      return KmceroKeystore.computeLegacyAppHmacHex(message);
    },
  };
}

/** Instala el provider nativo si el módulo está enlazado en este binario. */
export function installNativeSecurityProviders(): void {
  if (!KmceroKeystore.isNativeAvailable()) {
    return;
  }
  const provider = createNativeAppKeyProvider();
  setAppKeyProvider(provider);
  setPopSigner(provider);
}

export function isNativeKeystoreAvailable(): boolean {
  return KmceroKeystore.isNativeAvailable();
}

/**
 * True si el binario nativo tiene `KMCERO_BOOTSTRAP_HMAC` embebido.
 * Solo booleano (nunca el secreto). False en Expo Go / sin módulo.
 */
export function hasNativeBootstrapHmacConfigured(): boolean {
  try {
    if (!KmceroKeystore.isNativeAvailable()) return false;
    return KmceroKeystore.hasBootstrapHmacSecret();
  } catch {
    return false;
  }
}
