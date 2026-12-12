/**
 * API JS del módulo nativo KmceroKeystore (guía 04 §5.13).
 * En Expo Go `requireOptionalNativeModule` es null → hace falta EAS / development build.
 *
 * El secreto bootstrap HMAC vive en BuildConfig / Info.plist nativo (EAS `KMCERO_BOOTSTRAP_HMAC`).
 * JS solo pide MACs; nunca recibe el secreto en claro desde nativo.
 */

import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo-modules-core';

export type NativeSigningKeyInfo = {
  publicKeySpkiB64Url: string;
  jkt: string;
};

export type BootstrapMacResult = {
  kid: string;
  mac: string;
};

type NativeKeystoreModule = {
  /**
   * @param attestationChallenge nonce del servidor (UTF-8). Vacío/omitido = sin pedir attestation
   *   al crear la clave. Si hay challenge y la clave existente no tiene cadena hardware, migra.
   */
  ensureSigningKey(attestationChallenge?: string | null): Promise<NativeSigningKeyInfo>;
  /** Cadena X.509 Key Attestation: cada elemento base64url(DER). */
  getAttestationChain?(): Promise<string[]>;
  signBase64Url(payloadBytes: Uint8Array): Promise<string>;
  getSigningCertSha256Hex(): Promise<string>;
  pickBootstrapKid?(serverKids: string[]): string;
  computeBootstrapMac?(kid: string, bootstrapCanonical: string): Promise<BootstrapMacResult>;
  computeLegacyAppHmacHex?(message: string): Promise<string>;
  hasBootstrapHmacSecret?(): boolean;
  /** PBKDF2-HMAC-SHA256 síncrono (ALTCHA). Presente en builds con módulo actualizado. */
  pbkdf2HmacSha256?(password: Uint8Array, salt: Uint8Array, iterations: number, keyLength: number): Uint8Array;
  hasPbkdf2HmacSha256?(): boolean;
  requestPlayIntegrityToken?(nonce: string): Promise<string>;
};

const Native = requireOptionalNativeModule<NativeKeystoreModule>('KmceroKeystore');

const DEV_BUILD_REQUIRED =
  'KmceroKeystore requiere Development Build / EAS (no Expo Go). Usa `eas build --profile production` o `npx expo run:android`.';

export const KmceroKeystore = {
  isNativeAvailable(): boolean {
    return Boolean(Native);
  },

  async ensureSigningKey(attestationChallenge?: string | null): Promise<NativeSigningKeyInfo> {
    if (!Native) throw new Error(DEV_BUILD_REQUIRED);
    return Native.ensureSigningKey(attestationChallenge ?? '');
  },

  /**
   * Cadena X.509 asociada a la clave (Key Attestation). No interpreta integridad;
   * el servidor verifica. Lanza si no hay clave o el nativo no expone la API.
   */
  async getAttestationChain(): Promise<string[]> {
    if (!Native) throw new Error(DEV_BUILD_REQUIRED);
    if (!Native.getAttestationChain) {
      throw new Error('key_attestation_unsupported_native');
    }
    const chain = await Native.getAttestationChain();
    if (!Array.isArray(chain) || chain.length === 0) {
      throw new Error('key_attestation_chain_empty');
    }
    return chain.map(String);
  },

  async signBase64Url(bytes: Uint8Array): Promise<string> {
    if (!Native) throw new Error(DEV_BUILD_REQUIRED);
    return Native.signBase64Url(bytes);
  },

  async getSigningCertSha256Hex(): Promise<string> {
    if (!Native) throw new Error(DEV_BUILD_REQUIRED);
    return Native.getSigningCertSha256Hex();
  },

  pickBootstrapKid(serverKids: string[]): string {
    if (!Native?.pickBootstrapKid) {
      return serverKids[0] ?? 'legacy';
    }
    return Native.pickBootstrapKid(serverKids);
  },

  /**
   * Calcula bootstrap.mac en nativo. No devuelve el secreto HMAC.
   * `serverKids` se usa para elegir kid si el primero no está fijado; pasa `[kid]` ya resuelto.
   */
  async computeBootstrapMac(serverKids: string[], bootstrapCanonical: string): Promise<BootstrapMacResult> {
    if (!Native?.computeBootstrapMac) throw new Error(DEV_BUILD_REQUIRED);
    const kid = this.pickBootstrapKid(serverKids);
    return Native.computeBootstrapMac(kid, bootstrapCanonical);
  },

  /** MAC hex del flujo legacy app-hmac (t=3), calculado en nativo. */
  async computeLegacyAppHmacHex(message: string): Promise<string> {
    if (!Native?.computeLegacyAppHmacHex) throw new Error(DEV_BUILD_REQUIRED);
    return Native.computeLegacyAppHmacHex(message);
  },

  hasBootstrapHmacSecret(): boolean {
    if (!Native?.hasBootstrapHmacSecret) return false;
    return Native.hasBootstrapHmacSecret();
  },

  /** True si el nativo expone PBKDF2 síncrono (requiere rebuild tras actualizar el módulo). */
  hasPbkdf2HmacSha256(): boolean {
    if (!Native?.pbkdf2HmacSha256) return false;
    if (typeof Native.hasPbkdf2HmacSha256 === 'function') return Native.hasPbkdf2HmacSha256();
    return true;
  },

  /**
   * PBKDF2-HMAC-SHA256 nativo (sync JSI). ~100–1000× más rápido que JS puro en Hermes.
   * Lanza si no hay development/EAS build con el módulo actualizado.
   */
  pbkdf2HmacSha256(
    password: Uint8Array,
    salt: Uint8Array,
    iterations: number,
    keyLength = 32,
  ): Uint8Array {
    if (!Native?.pbkdf2HmacSha256) throw new Error(DEV_BUILD_REQUIRED);
    const out = Native.pbkdf2HmacSha256(password, salt, iterations, keyLength);
    return out instanceof Uint8Array ? out : new Uint8Array(out as ArrayLike<number>);
  },

  async getPlatformAttestationToken(nonce: string): Promise<string | null> {
    if (Platform.OS === 'android' && Native?.requestPlayIntegrityToken) {
      return Native.requestPlayIntegrityToken(nonce).catch(() => null);
    }
    return null;
  },
};
