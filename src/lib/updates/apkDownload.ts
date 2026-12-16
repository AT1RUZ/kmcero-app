import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import { File } from 'expo-file-system';
import * as Crypto from 'expo-crypto';
import * as Application from 'expo-application';
import * as IntentLauncher from 'expo-intent-launcher';
import { fetchAppVersionPolicy, type AppVersionPolicy } from '../../auth/forceUpdate';
import { t } from '../../i18n';

const KEY = 'kmcero.apk.download';
const DIRECTORY = `${FS.documentDirectory}apk/`;
export type ApkPhase = 'idle' | 'downloading' | 'paused' | 'retrying' | 'verifying' | 'ready' | 'installing' | 'error';
export type ApkState = { phase: ApkPhase; written: number; total: number; retry: number; error?: string; release?: AppVersionPolicy };
type Saved = { release: AppVersionPolicy; fileUri: string; savedAt: number; resumeData?: string };

export function canInstallApk(): boolean {
  const [major, minor] = (Application.nativeApplicationVersion ?? '0.0').split('.').map(Number);
  return Platform.OS === 'android' && (major > 1 || (major === 1 && minor >= 2));
}
/** Descarga directa del CDN de Expo cuando el backend entrega `apkUrl`; si no, redirect estable. */
function apkDownloadUrl(release: AppVersionPolicy): string {
  const direct = release.apkUrl?.trim();
  return direct && /^https:\/\//i.test(direct) ? direct : release.updateUrl;
}

export function validApkRelease(release: AppVersionPolicy): boolean {
  const url = (release.apkUrl?.trim() || release.updateUrl || '').trim();
  const codeOk = Number.isSafeInteger(release.latestVersionCode) && Number(release.latestVersionCode) > 0;
  if (!/^https:\/\//i.test(url) || !codeOk) return false;
  // El SHA-256 es opcional (el backend puede activar sin leer el APK): si viene, el
  // tamaño también debe ser válido. Android verifica la firma al instalar.
  if (!release.apkSha256) return true;
  return /^[a-f0-9]{64}$/i.test(release.apkSha256) && Number.isSafeInteger(release.apkSizeBytes) && Number(release.apkSizeBytes) > 0;
}

/** Android's legacy resumeData is a byte offset (Expo SDK 58 native implementation).
 * Persist metadata before transfer; recover the actual offset from disk after a process death.
 */
export class ApkDownloader {
  state: ApkState = { phase: 'idle', written: 0, total: 0, retry: 0 };
  private listeners = new Set<(state: ApkState) => void>();
  private task?: FS.DownloadResumable;
  private saved?: Saved;
  private stopped = false;
  private running?: Promise<void>;
  private wake?: () => void;
  subscribe = (listener: (state: ApkState) => void) => {
    this.listeners.add(listener); listener(this.state);
    return () => { this.listeners.delete(listener); };
  };
  private emit(patch: Partial<ApkState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((listener) => listener(this.state));
  }
  async restore() {
    if (Platform.OS !== 'android' || this.saved || this.running) return;
    const value = await AsyncStorage.getItem(KEY);
    if (!value) return;
    try {
      const saved = JSON.parse(value) as Saved;
      const expected = `${DIRECTORY}kmcero-${saved.release.latestVersionCode}.apk`;
      if (!validApkRelease(saved.release) || saved.fileUri !== expected || Date.now() - saved.savedAt > 7 * 86400000) {
        await AsyncStorage.removeItem(KEY); return;
      }
      this.saved = saved;
      const info = await FS.getInfoAsync(saved.fileUri);
      this.emit({ phase: 'paused', written: info.exists ? info.size : 0, total: saved.release.apkSizeBytes ?? 0, release: saved.release });
    } catch { await AsyncStorage.removeItem(KEY); }
  }
  start(release: AppVersionPolicy): Promise<void> {
    if (this.running) return this.running;
    this.stopped = false;
    this.running = this.prepareAndTransfer(release).finally(() => { this.running = undefined; this.task = undefined; });
    return this.running;
  }
  private async prepareAndTransfer(release: AppVersionPolicy) {
    if (Platform.OS !== 'android' || !validApkRelease(release)) throw new Error(t('apk_invalid_release'));
    const expectedSize = release.apkSizeBytes && release.apkSizeBytes > 0 ? release.apkSizeBytes : 0;
    if (this.saved && (this.saved.release.latestVersionCode !== release.latestVersionCode || this.saved.release.apkSha256 !== release.apkSha256)) {
      await FS.deleteAsync(this.saved.fileUri, { idempotent: true });
      this.saved = undefined;
    }
    await FS.makeDirectoryAsync(DIRECTORY, { intermediates: true });
    if (expectedSize && await FS.getFreeDiskStorageAsync() < expectedSize * 2.2) throw new Error(t('apk_no_space'));
    const fileUri = `${DIRECTORY}kmcero-${release.latestVersionCode}.apk`;
    for (const name of await FS.readDirectoryAsync(DIRECTORY)) {
      if (!/^kmcero-\d+\.apk$/.test(name) || `${DIRECTORY}${name}` === fileUri) continue;
      await FS.deleteAsync(`${DIRECTORY}${name}`, { idempotent: true });
    }
    this.saved = { release, fileUri, savedAt: Date.now() };
    await AsyncStorage.setItem(KEY, JSON.stringify(this.saved));
    this.emit({ release, total: expectedSize, retry: 0, error: undefined });
    if (this.stopped) return;
    await this.transfer();
  }
  private async transfer() {
    const saved = this.saved!;
    let checksumRetries = 0;
    let rangeReset = false;
    for (let attempt = 0; attempt <= 5 && !this.stopped; attempt++) {
      try {
        const info = await FS.getInfoAsync(saved.fileUri);
        const offset = info.exists ? info.size : 0;
        const expected = saved.release.apkSizeBytes && saved.release.apkSizeBytes > 0 ? saved.release.apkSizeBytes : 0;
        if (!expected || offset !== expected) {
          this.emit({ phase: 'downloading', written: offset });
          this.task = FS.createDownloadResumable(apkDownloadUrl(saved.release), saved.fileUri, {}, (progress) => {
            if (!this.stopped) this.emit({ written: progress.totalBytesWritten, total: expected || progress.totalBytesExpectedToWrite || 0 });
          }, offset > 0 ? String(offset) : undefined);
          const result = await this.task.downloadAsync();
          if (this.stopped || !result) return;
          if (result.status !== 200 && result.status !== 206) {
            // Expo Android writes error response bodies too. Restore the valid prefix.
            const file = new File(saved.fileUri);
            if (offset) { const prefix = (await file.bytes()).slice(0, offset); file.write(prefix); }
            else await FS.deleteAsync(saved.fileUri, { idempotent: true });
            if (result.status === 416 && !rangeReset) {
              rangeReset = true; await FS.deleteAsync(saved.fileUri, { idempotent: true }); continue;
            }
            if (result.status === 403 || result.status === 404) {
              const fresh = await fetchAppVersionPolicy();
              if (fresh && fresh.latestVersionCode === saved.release.latestVersionCode && fresh.apkSha256 === saved.release.apkSha256 && validApkRelease(fresh)) {
                saved.release = fresh; await AsyncStorage.setItem(KEY, JSON.stringify(saved));
              }
            }
            throw new Error(`HTTP ${result.status}`);
          }
          // Server ignored Range: Android appended a full file. Never install it.
          if (offset > 0 && result.status === 200) {
            await FS.deleteAsync(saved.fileUri, { idempotent: true });
            throw new Error(t('apk_range_reset'));
          }
        }
        if (this.stopped) return;
        const expectedHash = saved.release.apkSha256;
        if (expected || expectedHash) {
          this.emit({ phase: 'verifying' });
          const file = new File(saved.fileUri);
          const bytes = await file.bytes();
          const digest = await Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, bytes);
          const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
          if (this.stopped) return;
          if ((expected > 0 && bytes.length !== expected) || (expectedHash ? hash !== expectedHash : false)) {
            await FS.deleteAsync(saved.fileUri, { idempotent: true });
            if (checksumRetries++ === 0) { attempt--; continue; }
            this.emit({ phase: 'error', error: t('apk_checksum_error') }); return;
          }
          this.emit({ phase: 'ready', written: bytes.length }); return;
        }
        const finalInfo = await FS.getInfoAsync(saved.fileUri);
        this.emit({ phase: 'ready', written: finalInfo.exists ? finalInfo.size : 0 }); return;
      } catch (error) {
        if (this.stopped) return;
        if (attempt === 5) {
          this.emit({ phase: 'error', error: error instanceof Error ? error.message : String(error) }); return;
        }
        this.emit({ phase: 'retrying', retry: attempt + 1 });
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => { this.wake = undefined; resolve(); }, 2000 * 2 ** attempt);
          this.wake = () => { clearTimeout(timer); this.wake = undefined; resolve(); };
        });
      }
    }
  }
  async pause() {
    this.stopped = true; this.wake?.();
    if (this.task && this.state.phase === 'downloading') {
      const pause = await this.task.pauseAsync().catch(() => null);
      if (pause && this.saved) this.saved.resumeData = pause.resumeData;
    }
    await this.running;
    if (this.saved) await AsyncStorage.setItem(KEY, JSON.stringify(this.saved));
    this.emit({ phase: 'paused' });
  }
  async cancel() {
    await this.pause();
    if (this.saved) await FS.deleteAsync(this.saved.fileUri, { idempotent: true });
    await AsyncStorage.removeItem(KEY); this.saved = undefined;
    this.emit({ phase: 'idle', written: 0, total: 0, release: undefined, error: undefined });
  }
  async install() {
    if (!canInstallApk() || !this.saved || !['ready', 'installing'].includes(this.state.phase)) throw new Error(t('apk_native_required'));
    this.emit({ phase: 'installing' });
    try {
      const uri = await FS.getContentUriAsync(this.saved.fileUri);
      await IntentLauncher.startActivityAsync('android.intent.action.VIEW', { data: uri, type: 'application/vnd.android.package-archive', flags: 1 });
      this.emit({ phase: 'ready' });
    } catch (error) {
      this.emit({ phase: 'ready', error: t('apk_install_permission') });
      throw error;
    }
  }
}
export const apkDownloader = new ApkDownloader();
export async function openInstallSettings() {
  await IntentLauncher.startActivityAsync('android.settings.MANAGE_UNKNOWN_APP_SOURCES', { data: `package:${Application.applicationId}` });
}
