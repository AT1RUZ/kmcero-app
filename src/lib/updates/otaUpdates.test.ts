/**
 * OTA: sin nativo / isEnabled=false → disabled; con update → available.
 * Helpers C9: versión instalada, límites pause/resume, detección APK URL.
 */

const mockState = {
  isEnabled: false,
  channel: 'production' as string | null,
  updateId: 'upd-1' as string | null,
  runtimeVersion: '1.0.0' as string | null,
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
  reloadAsync: jest.fn(),
};

jest.mock('expo-updates', () => ({
  get isEnabled() {
    return mockState.isEnabled;
  },
  get channel() {
    return mockState.channel;
  },
  get updateId() {
    return mockState.updateId;
  },
  get runtimeVersion() {
    return mockState.runtimeVersion;
  },
  checkForUpdateAsync: (...args: unknown[]) => mockState.checkForUpdateAsync(...args),
  fetchUpdateAsync: (...args: unknown[]) => mockState.fetchUpdateAsync(...args),
  reloadAsync: (...args: unknown[]) => mockState.reloadAsync(...args),
}));

jest.mock('../../api/config', () => ({
  APP_VERSION_NAME: '1.2.3',
  APP_VERSION_CODE: 42,
}));

import {
  APK_FILE_DOWNLOAD_SUPPORTED,
  checkAndFetchOtaUpdate,
  formatVersionLabel,
  getInstalledAppVersion,
  getOtaRuntimeInfo,
  looksLikeApkDownloadUrl,
  reloadAfterOtaUpdate,
} from './otaUpdates';

describe('otaUpdates', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState.isEnabled = false;
  });

  it('disabled si Updates.isEnabled es false', async () => {
    await expect(checkAndFetchOtaUpdate()).resolves.toEqual({ status: 'disabled' });
    expect(mockState.checkForUpdateAsync).not.toHaveBeenCalled();
  });

  it('up_to_date cuando no hay update', async () => {
    mockState.isEnabled = true;
    mockState.checkForUpdateAsync.mockResolvedValue({ isAvailable: false });
    await expect(checkAndFetchOtaUpdate()).resolves.toEqual({ status: 'up_to_date' });
    expect(mockState.fetchUpdateAsync).not.toHaveBeenCalled();
  });

  it('available + fetch cuando hay update', async () => {
    mockState.isEnabled = true;
    mockState.checkForUpdateAsync.mockResolvedValue({ isAvailable: true });
    mockState.fetchUpdateAsync.mockResolvedValue({});
    await expect(checkAndFetchOtaUpdate()).resolves.toEqual({
      status: 'available',
      fetched: true,
    });
    expect(mockState.fetchUpdateAsync).toHaveBeenCalled();
  });

  it('error si checkForUpdateAsync lanza', async () => {
    mockState.isEnabled = true;
    mockState.checkForUpdateAsync.mockRejectedValue(new Error('network'));
    await expect(checkAndFetchOtaUpdate()).resolves.toEqual({
      status: 'error',
      message: 'network',
    });
  });

  it('reloadAfterOtaUpdate solo si enabled', async () => {
    await reloadAfterOtaUpdate();
    expect(mockState.reloadAsync).not.toHaveBeenCalled();
    mockState.isEnabled = true;
    await reloadAfterOtaUpdate();
    expect(mockState.reloadAsync).toHaveBeenCalled();
  });

  it('getInstalledAppVersion usa name/code de config', () => {
    expect(getInstalledAppVersion()).toEqual({ name: '1.2.3', code: 42 });
  });

  it('getOtaRuntimeInfo marca supportsFilePauseResume=false', () => {
    mockState.isEnabled = true;
    expect(getOtaRuntimeInfo()).toEqual({
      enabled: true,
      channel: 'production',
      updateId: 'upd-1',
      runtimeVersion: '1.0.0',
      supportsFilePauseResume: false,
    });
    expect(APK_FILE_DOWNLOAD_SUPPORTED).toBe(false);
  });

  it('formatVersionLabel combina name y code', () => {
    expect(formatVersionLabel({ name: '2.0.0', code: 9 })).toBe('2.0.0 (9)');
    expect(formatVersionLabel({ name: '2.0.0' })).toBe('2.0.0');
    expect(formatVersionLabel({ code: 9 })).toBe('9');
    expect(formatVersionLabel({})).toBe('—');
  });

  it('looksLikeApkDownloadUrl solo https .apk', () => {
    expect(looksLikeApkDownloadUrl('https://cdn.example.com/app-release.apk')).toBe(true);
    expect(looksLikeApkDownloadUrl('https://cdn.example.com/app-release.apk?x=1')).toBe(true);
    expect(looksLikeApkDownloadUrl('https://www.kmcero.cu/descargar-app')).toBe(false);
    expect(looksLikeApkDownloadUrl('http://cdn.example.com/app.apk')).toBe(false);
    expect(looksLikeApkDownloadUrl(undefined)).toBe(false);
  });
});
