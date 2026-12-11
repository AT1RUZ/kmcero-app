import {
  DEFAULT_TELEGRAM_SUPPORT_URL,
  buildSupportMailtoUrl,
  resolveSupportEmail,
  resolveTelegramSupportUrl,
} from './contactSupport';

describe('contactSupport', () => {
  describe('resolveTelegramSupportUrl', () => {
    it('usa el env si hay URL', () => {
      expect(resolveTelegramSupportUrl(' https://t.me/kmcero ')).toBe('https://t.me/kmcero');
    });

    it('cae al fallback web si falta el env o no es https', () => {
      expect(resolveTelegramSupportUrl(undefined)).toBe(DEFAULT_TELEGRAM_SUPPORT_URL);
      expect(resolveTelegramSupportUrl('')).toBe(DEFAULT_TELEGRAM_SUPPORT_URL);
      expect(resolveTelegramSupportUrl('   ')).toBe(DEFAULT_TELEGRAM_SUPPORT_URL);
      expect(resolveTelegramSupportUrl('http://t.me/inseguro')).toBe(DEFAULT_TELEGRAM_SUPPORT_URL);
    });
  });

  describe('resolveSupportEmail', () => {
    it('devuelve email válido', () => {
      expect(resolveSupportEmail(' soporte@kmcero.cu ')).toBe('soporte@kmcero.cu');
    });

    it('rechaza vacío o sin @', () => {
      expect(resolveSupportEmail(undefined)).toBeNull();
      expect(resolveSupportEmail('')).toBeNull();
      expect(resolveSupportEmail('not-an-email')).toBeNull();
    });
  });

  describe('buildSupportMailtoUrl', () => {
    it('arma mailto sin asunto', () => {
      expect(buildSupportMailtoUrl('a@b.cu')).toBe('mailto:a@b.cu');
    });

    it('codifica el asunto', () => {
      expect(buildSupportMailtoUrl('a@b.cu', 'Ayuda KM CERO')).toBe(
        `mailto:a@b.cu?subject=${encodeURIComponent('Ayuda KM CERO')}`,
      );
    });
  });
});
