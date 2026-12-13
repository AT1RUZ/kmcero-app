import { ALERTS_CHANNEL_ID, DEFAULT_CHANNEL_ID } from './pushChannels';

describe('pushChannels ids', () => {
  it('exporta ids estables para Android', () => {
    expect(DEFAULT_CHANNEL_ID).toBe('default');
    expect(ALERTS_CHANNEL_ID).toBe('kmcero-alerts');
  });
});
