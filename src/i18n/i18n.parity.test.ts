import { createApiError, apiErrorFromGraphql, apiErrorFromHttp } from '../api/errors';
import { en } from './en';
import { es } from './es';
import {
  captchaLoadDiagCode,
  formatCaptchaLoadFailedAlert,
  orderStatusLabel,
  paymentStatusLabel,
  setLocaleForTests,
  t,
  userErrorMessage,
} from './index';

function placeholders(s: string): string[] {
  return (s.match(/\{\w+\}/g) ?? []).sort();
}

describe('i18n: paridad es/en', () => {
  it('es y en tienen exactamente las mismas claves', () => {
    const esKeys = Object.keys(es).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys.filter((k) => !esKeys.includes(k))).toEqual([]);
    expect(esKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
  });

  it('ningún texto está vacío', () => {
    for (const [k, v] of [...Object.entries(es), ...Object.entries(en)]) {
      expect({ k, ok: typeof v === 'string' && v.trim().length > 0 }).toEqual({ k, ok: true });
    }
  });

  it('los placeholders {x} coinciden entre idiomas', () => {
    for (const key of Object.keys(es) as Array<keyof typeof es>) {
      expect({ key, ph: placeholders(en[key]) }).toEqual({ key, ph: placeholders(es[key]) });
    }
  });
});

describe('i18n: interpolación y etiquetas', () => {
  afterEach(() => setLocaleForTests(null));

  it('interpola parámetros', () => {
    setLocaleForTests('es');
    expect(t('order_number', { order: 'KM-1' })).toBe('Pedido KM-1');
    setLocaleForTests('en');
    expect(t('order_number', { order: 'KM-1' })).toBe('Order KM-1');
  });

  it('etiquetas de estado con fallback', () => {
    setLocaleForTests('es');
    expect(paymentStatusLabel('PAID')).toBe(paymentStatusLabel('COMPLETED'));
    expect(orderStatusLabel('READY_FOR_PICKUP')).toBe('Listo para recoger');
    expect(orderStatusLabel('ALGO_NUEVO')).toBe(t('status_unknown'));
  });
});

/** Algunos errores de dispositivo/meta añaden `[code/status]`; el texto base debe coincidir. */
function expectUserFacingBase(actual: string, base: string): void {
  expect(actual === base || actual.startsWith(`${base} [`)).toBe(true);
}

describe('userErrorMessage', () => {
  beforeEach(() => setLocaleForTests('es'));
  afterEach(() => setLocaleForTests(null));

  it('oculta mensajes técnicos', () => {
    expect(userErrorMessage(new Error('TypeError: x is undefined'))).toBe(t('error_generic'));
    expectUserFacingBase(
      userErrorMessage(apiErrorFromHttp({ status: 500, body: { error: 'Prisma P2002' } })),
      t('error_generic'),
    );
    expectUserFacingBase(userErrorMessage(apiErrorFromHttp({ status: 418 })), t('error_generic'));
    expectUserFacingBase(
      userErrorMessage(
        apiErrorFromGraphql({
          message: 'Cannot query field "foo" on type "Order".',
          extensions: { code: 'GRAPHQL_VALIDATION_FAILED' },
        }),
      ),
      t('error_generic'),
    );
    expectUserFacingBase(
      userErrorMessage(createApiError('UNKNOWN', 'meta.ops[3] no disponible')),
      t('error_generic'),
    );
  });

  it('muestra mensajes de negocio del servidor', () => {
    const err = apiErrorFromGraphql({ message: 'Stock insuficiente', extensions: { code: 'BAD_USER_INPUT' } });
    expectUserFacingBase(userErrorMessage(err), 'Stock insuficiente');
    expectUserFacingBase(
      userErrorMessage(apiErrorFromHttp({ status: 400, body: { error: 'Teléfono inválido' } })),
      'Teléfono inválido',
    );
  });

  it('distingue timeout de error de red', () => {
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    expectUserFacingBase(
      userErrorMessage(createApiError('NETWORK_ERROR', 'x', { cause: abort })),
      t('error_timeout'),
    );
    expectUserFacingBase(userErrorMessage(createApiError('NETWORK_ERROR', 'x')), t('error_network'));
  });

  it('UNAUTHENTICATED con mensaje de negocio no muestra 401 ni sesión genérica', () => {
    const err = apiErrorFromGraphql({
      message: 'Credenciales inválidas.',
      extensions: { code: 'UNAUTHENTICATED' },
    });
    expect(userErrorMessage(err)).toBe('Credenciales inválidas.');
    expect(userErrorMessage(createApiError('UNAUTHENTICATED', 'No autenticado'))).toBe(
      t('error_unauthenticated'),
    );
  });


  it('explica build nativo / meta / 404 de ruta con código seguro', () => {
    expect(
      userErrorMessage(
        createApiError('UNKNOWN', 'Se necesita un build nativo con kmcero-keystore', {
          userFacing: true,
          action: 'checkClockAndReattest',
        }),
      ),
    ).toContain(t('error_native_build_required'));
    expect(
      userErrorMessage(
        createApiError('UNKNOWN', 'No se pudo leer meta (decrypt_failed)', { userFacing: true }),
      ),
    ).toContain(t('error_meta_bootstrap'));
    expect(userErrorMessage(apiErrorFromHttp({ status: 404, body: '' }))).toContain('NOT_FOUND_EMPTY');
  });

  it('MetaError / SecurityConfigError crudos no quedan en fallback genérico', () => {
    const metaErr = Object.assign(new Error('No se pudo descifrar meta'), {
      name: 'MetaError',
      code: 'decrypt_failed',
    });
    expect(userErrorMessage(metaErr, 'captcha_load_failed')).toContain(t('error_meta_bootstrap'));
    expect(userErrorMessage(metaErr, 'captcha_load_failed')).toContain('meta/decrypt_failed');

    const cfgErr = Object.assign(new Error('Falta clave'), {
      name: 'SecurityConfigError',
      variable: 'EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY',
    });
    expect(userErrorMessage(cfgErr, 'captcha_load_failed')).toContain(t('error_meta_bootstrap'));
  });
});

describe('formatCaptchaLoadFailedAlert', () => {
  beforeEach(() => setLocaleForTests('es'));
  afterEach(() => setLocaleForTests(null));

  it('siempre incluye captcha_load_failed y el código meta si existe', () => {
    const err = createApiError('UNKNOWN', 'No se pudo leer meta (decrypt_failed)', {
      userFacing: true,
      httpStatus: 200,
      cause: Object.assign(new Error('decrypt'), { name: 'MetaError', code: 'decrypt_failed' }),
    });
    const body = formatCaptchaLoadFailedAlert(err);
    expect(body).toContain(t('captcha_load_failed'));
    expect(body).toContain(t('error_meta_bootstrap'));
    expect(captchaLoadDiagCode(err)).toBe('meta/decrypt_failed');
    expect(body).toContain('meta/decrypt_failed');
    expect(body).toMatch(/phase=meta status=200 code=meta\/decrypt_failed/);
    expect(body).toMatch(/keys transport=\d salt=\d hmac=\d/);
  });

  it('con error genérico incluye fase/status/código y flags de claves', () => {
    const body = formatCaptchaLoadFailedAlert(new Error('TypeError: boom'));
    expect(body).toContain(t('captcha_load_failed'));
    expect(body).toMatch(/phase=challenge status=- code=UNKNOWN/);
    expect(body).toMatch(/keys transport=\d salt=\d hmac=\d/);
  });

  it('400 vacío → BAD_REQUEST_EMPTY (fase attest) + purpose + body=empty', () => {
    const err = apiErrorFromHttp({ status: 400, body: '' });
    expect(err.code).toBe('BAD_REQUEST_EMPTY');
    const body = formatCaptchaLoadFailedAlert(err, { purpose: 'login' });
    expect(body).toContain(t('error_device_check'));
    expect(body).toMatch(/phase=attest status=400 code=BAD_REQUEST_EMPTY purpose=login/);
    expect(body).toContain('body=empty');
    expect(body).toMatch(/env popOrigin=\d channel=\S+ vc=\d+ popT4=[-01] mode=\S+/);
    expect(body).toMatch(/enroll pkg=\S+ cert=\S+ http=\S+ path=\S+ chain=\S+ body=\S+/);
  });

  it('400 vacío tras step=challenge sigue fase attest + step en la línea', () => {
    const err = apiErrorFromHttp({ status: 400, body: '' });
    (err as { captchaLoadStep?: string }).captchaLoadStep = 'challenge';
    const body = formatCaptchaLoadFailedAlert(err, { purpose: 'login' });
    expect(body).toMatch(/phase=attest status=400 code=BAD_REQUEST_EMPTY purpose=login step=challenge/);
  });

  it('400 con mensaje de servidor incluye purpose y msg snippet', () => {
    const err = apiErrorFromHttp({
      status: 400,
      body: { error: 'captcha unavailable right now' },
    });
    expect(err.code).toBe('UNKNOWN');
    const body = formatCaptchaLoadFailedAlert(err, { purpose: 'login' });
    expect(body).toMatch(/phase=challenge status=400 code=UNKNOWN purpose=login/);
    expect(body).toMatch(/msg=captcha unavailable right now/);
  });
});
