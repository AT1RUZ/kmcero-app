import { createApiError } from '../../api/errors';
import { setLocaleForTests, t } from '../../i18n';
import { feedbackMessage } from './showFeedback';

describe('showFeedback / feedbackMessage (C16)', () => {
  beforeEach(() => setLocaleForTests('es'));
  afterEach(() => setLocaleForTests(null));

  it('mapea auth, captcha, rate limit y stock', () => {
    expect(feedbackMessage(createApiError('UNAUTHENTICATED', 'x'))).toBe(t('error_unauthenticated'));
    expect(feedbackMessage(createApiError('CAPTCHA_WRONG', 'x'))).toBe(t('error_captcha'));
    expect(feedbackMessage(createApiError('RATE_LIMITED', 'x'))).toBe(t('error_rate_limited'));
    expect(
      feedbackMessage(createApiError('RATE_LIMITED', 'x', { retryAfterSec: 12 })),
    ).toBe(t('error_rate_limited_wait', { seconds: 12 }));
    expect(feedbackMessage(createApiError('OUT_OF_STOCK', 'Sin stock'))).toBe('Sin stock');
    expect(feedbackMessage(createApiError('BAD_USER_INPUT', 'Stock insuficiente', { userFacing: true }))).toBe(
      'Stock insuficiente',
    );
  });
});
