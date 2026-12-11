import { createApiError, apiErrorFromGraphql, apiErrorFromHttp } from '../api/errors';
import { en } from './en';
import { es } from './es';
import {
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
});
