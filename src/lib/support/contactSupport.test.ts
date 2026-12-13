import {
  DEFAULT_TELEGRAM_SUPPORT_URL,
  buildSupportMailtoUrl,
  parseBanContact,
  pickSupportEmail,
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

  describe('pickSupportEmail', () => {
    it('prefiere el email dinámico de ban-status', () => {
      expect(pickSupportEmail(' admin@kmcero.cu ', 'fallback@kmcero.cu')).toBe('admin@kmcero.cu');
    });

    it('usa el fallback de env si falta el dinámico', () => {
      expect(pickSupportEmail(null, ' fallback@kmcero.cu ')).toBe('fallback@kmcero.cu');
      expect(pickSupportEmail(undefined, 'fallback@kmcero.cu')).toBe('fallback@kmcero.cu');
      expect(pickSupportEmail('', 'fallback@kmcero.cu')).toBe('fallback@kmcero.cu');
    });

    it('devuelve null si ambos fallan', () => {
      expect(pickSupportEmail(null, undefined)).toBeNull();
      expect(pickSupportEmail('bad', '')).toBeNull();
    });
  });

  describe('parseBanContact', () => {
    it('extrae adminEmail / telegramUrl / siteName', () => {
      expect(
        parseBanContact({
          adminEmail: ' soporte@kmcero.cu ',
          telegramUrl: 'https://t.me/x',
          siteName: 'KM CERO',
        }),
      ).toEqual({
        adminEmail: 'soporte@kmcero.cu',
        telegramUrl: 'https://t.me/x',
        siteName: 'KM CERO',
      });
    });

    it('tolera contact vacío o inválido', () => {
      expect(parseBanContact(null)).toEqual({
        adminEmail: null,
        telegramUrl: null,
        siteName: null,
      });
      expect(parseBanContact({})).toEqual({
        adminEmail: null,
        telegramUrl: null,
        siteName: null,
      });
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

    it('codifica asunto y cuerpo', () => {
      expect(buildSupportMailtoUrl('a@b.cu', 'Asunto', 'Cuerpo\nlinea')).toBe(
        `mailto:a@b.cu?subject=${encodeURIComponent('Asunto')}&body=${encodeURIComponent('Cuerpo\nlinea')}`,
      );
    });
  });
});
