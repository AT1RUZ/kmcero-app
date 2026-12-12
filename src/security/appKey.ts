/**
 * Attest `app-key` (t=4): canonicals de inscripción y bootstrap (02 §4.1 Capa 4, puntos 1-3).
 * La clave EC P-256, firma, cert del APK y MAC de bootstrap los aporta `AppKeyProvider`
 * (nativo). El stub lanza en Expo Go; `installNativeSecurityProviders()` registra el módulo.
 */

import { NotImplementedError } from '../api/stubs';
import { bytesToBase64Url, utf8ToBytes } from './crypto/encoding';
import { hmacSha256Bytes, sha256Bytes } from './crypto/sha256';
import type { PopSigner } from './pop';

export interface AppSigningKeyInfo {
  publicKeySpkiB64Url: string;
  /** base64url(SHA256(spkiDer)), 43 caracteres. */
  jkt: string;
}

export interface BootstrapMacResult {
  kid: string;
  mac: string;
}

export interface AppKeyProvider extends PopSigner {
  /**
   * Asegura clave EC P-256. En Android, `attestationChallenge` (nonce del challenge)
   * pide Key Attestation al crear/migrar la clave. No decide confianza localmente.
   */
  ensureSigningKey(attestationChallenge?: string): Promise<AppSigningKeyInfo>;
  /**
   * Cadena X.509 Key Attestation (base64url DER). Solo Android con módulo actualizado.
   * Ausente o vacío → el caller reporta error; no se finge cadena.
   */
  getAttestationChain?(): Promise<string[]>;
  getSigningCertSha256Hex(): Promise<string>;
  /** Elige el kid de bootstrap entre los anunciados por el servidor. */
  pickBootstrapKid(serverKids: string[]): string;
  /**
   * Calcula bootstrap.mac para el kid y canonical dados.
   * Preferible en nativo: el secreto HMAC no debe cruzar a JS en producción.
   */
  computeBootstrapMac(kid: string, bootstrapCanonical: string): Promise<BootstrapMacResult>;
  /** MAC hex del flujo legacy app-hmac (mismo secreto bootstrap en nativo). */
  computeLegacyAppHmacHex?(message: string): Promise<string>;
}

const REF = '04-implementacion-expo-pantallas-y-nativos.md §5.13';

function notImplemented<T>(feature: string): Promise<T> {
  return Promise.reject(
    new NotImplementedError(
      `${feature}: hace falta EAS / development build (no Expo Go); módulo nativo kmcero-keystore`,
      REF,
    ),
  );
}

export const nativeAppKeyProviderStub: AppKeyProvider = {
  isAvailable: () => false,
  signBase64Url: () => notImplemented('firma ECDSA P-256 del Keystore'),
  ensureSigningKey: () => notImplemented('generación de clave EC P-256 en Keystore'),
  getAttestationChain: () => notImplemented('cadena Key Attestation del Keystore'),
  getSigningCertSha256Hex: () => notImplemented('lectura del certificado de firma del APK'),
  pickBootstrapKid: (serverKids) => serverKids[0] ?? 'legacy',
  computeBootstrapMac: () => notImplemented('MAC bootstrap app-key (nativo)'),
  computeLegacyAppHmacHex: () => notImplemented('MAC legacy app-hmac (nativo)'),
};

let currentProvider: AppKeyProvider = nativeAppKeyProviderStub;

export function setAppKeyProvider(provider: AppKeyProvider): void {
  currentProvider = provider;
}

export function getAppKeyProvider(): AppKeyProvider {
  return currentProvider;
}

export function computeJkt(spkiDer: Uint8Array): string {
  return bytesToBase64Url(sha256Bytes(spkiDer));
}

export interface EnrollCanonicalInput {
  nonce: string;
  packageId: string;
  certSha256: string;
  versionCode: number;
  channel: string;
  jkt: string;
}

export function buildEnrollCanonical(input: EnrollCanonicalInput): string {
  return [
    'KM-CERO-ENROLL/1',
    input.nonce,
    input.packageId,
    input.certSha256.toLowerCase(),
    String(input.versionCode),
    input.channel,
    input.jkt,
  ].join('\n');
}

export function buildBootstrapCanonical(kid: string, enrollCanonical: string, registrationSignature: string): string {
  const enrollHash = bytesToBase64Url(sha256Bytes(utf8ToBytes(enrollCanonical)));
  return ['KM-CERO-BOOTSTRAP/1', kid, enrollHash, registrationSignature].join('\n');
}

/**
 * Solo tests / fallback JS de emergencia local.
 * En producción el MAC se calcula en nativo (`KmceroKeystore.computeBootstrapMac`).
 */
export function computeBootstrapMac(secret: string, bootstrapCanonical: string): string {
  return bytesToBase64Url(hmacSha256Bytes(utf8ToBytes(secret), utf8ToBytes(bootstrapCanonical)));
}
