/**
 * OTA: sin nativo / isEnabled=false → disabled; con update → available.
 */

const mockState = {
  isEnabled: false,
  checkForUpdateAsync: jest.fn(),
  fetchUpdateAsync: jest.fn(),
  reloadAsync: jest.fn(),
};

jest.mock('expo-updates', () => ({
  get isEnabled() {
    return mockState.isEnabled;
  },
  checkForUpdateAsync: (...args: unknown[]) => mockState.checkForUpdateAsync(...args),
  fetchUpdateAsync: (...args: unknown[]) => mockState.fetchUpdateAsync(...args),
  reloadAsync: (...args: unknown[]) => mockState.reloadAsync(...args),
}));

import { checkAndFetchOtaUpdate, reloadAfterOtaUpdate } from './otaUpdates';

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
});
