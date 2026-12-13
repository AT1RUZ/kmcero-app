import { getLocale, setLocale, setLocaleForTests, t, tErrorCode } from './index';

describe('i18n', () => {
  afterEach(() => {
    setLocaleForTests(null);
  });

  it('resuelve claves críticas en español', () => {
    setLocaleForTests('es');
    expect(t('login_title')).toContain('KM CERO');
    expect(t('pay_transfermovil')).toContain('Transfermóvil');
    expect(t('offline_banner')).toBe('Sin conexión');
    expect(t('error_unauthenticated')).toBeTruthy();
  });

  it('resuelve claves críticas en inglés', () => {
    setLocaleForTests('en');
    expect(getLocale()).toBe('en');
    expect(t('login_title')).toContain('KM CERO');
    expect(t('shop_add_to_cart')).toBe('Add to cart');
    expect(t('offline_banner')).toBe('No connection');
  });

  it('setLocale cambia el locale activo', () => {
    setLocale('en');
    expect(getLocale()).toBe('en');
    expect(t('language_select')).toBe('Language');
    setLocale('es');
    expect(getLocale()).toBe('es');
    expect(t('language_select')).toBe('Idioma');
  });

  it('mapea códigos de error API', () => {
    setLocaleForTests('es');
    expect(tErrorCode('NETWORK_ERROR')).toBe(t('error_network'));
    expect(tErrorCode('CLIENT_OUT_OF_SYNC')).toBe(t('error_out_of_sync'));
    expect(tErrorCode('UNKNOWN', 'detalle')).toBe('detalle');
  });
});
