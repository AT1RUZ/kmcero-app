import { en } from '../../i18n/en';
import { es } from '../../i18n/es';
import { DEV_FEEDBACK_PLACEHOLDER } from './DeveloperFeedbackPlaceholder';

describe('C18 developer feedback placeholder', () => {
  it('no expone API ni CTA activo', () => {
    expect(DEV_FEEDBACK_PLACEHOLDER.hasApi).toBe(false);
    expect(DEV_FEEDBACK_PLACEHOLDER.ctaDisabled).toBe(true);
  });

  it('tiene copy i18n es/en para título, cuerpo, soon y CTA', () => {
    const keys = [
      'dev_feedback_title',
      'dev_feedback_body',
      'dev_feedback_soon',
      'dev_feedback_cta',
      'account_hub_developer_feedback',
    ] as const;

    for (const key of keys) {
      expect(es[key].trim().length).toBeGreaterThan(0);
      expect(en[key].trim().length).toBeGreaterThan(0);
    }

    expect(es.dev_feedback_title).toMatch(/comentarios/i);
    expect(es.dev_feedback_cta.toLowerCase()).toContain('próximamente');
    expect(en.dev_feedback_cta.toLowerCase()).toContain('coming soon');
  });
});
