import { scrubBreadcrumb, scrubEvent, scrubText, stripQuery } from './scrub';

describe('scrubText', () => {
  it('oculta correo, carnet, teléfono cubano y tokens', () => {
    const out = scrubText(
      'user ana.perez@mail.cu ci 85010112345 tel +53 52345678 auth Bearer abc.def-123 jwt eyJhbGciOi.eyJzdWIiOi.c2lnbmF0dXJl',
    );
    expect(out).not.toMatch(/ana\.perez|85010112345|52345678|abc\.def|eyJhbGci/);
    expect(out).toContain('[email]');
    expect(out).toContain('[id]');
    expect(out).toContain('[phone]');
    expect(out).toContain('Bearer [token]');
    expect(out).toContain('[jwt]');
  });

  it('no altera texto sin datos personales', () => {
    expect(scrubText('NETWORK_ERROR en orders.list')).toBe('NETWORK_ERROR en orders.list');
  });
});

describe('scrubEvent', () => {
  it('elimina usuario, cuerpos, cookies, query y cabeceras sensibles', () => {
    const event = scrubEvent({
      user: { email: 'a@b.cu' },
      extra: { phone: '52345678' },
      message: 'fallo para a@b.cu',
      request: {
        url: 'https://www.kmcero.cu/api/transfermovil/pay-session?orderNumber=KM-1',
        headers: { Authorization: 'Bearer x', 'X-CS': 'y', 'content-type': 'json' },
        data: { password: 'secret' },
        cookies: 'sid=1',
        query_string: 'orderNumber=KM-1',
      },
      exception: { values: [{ value: 'carnet 85010112345 inválido' }] },
      breadcrumbs: [
        { category: 'console', message: 'log a@b.cu' },
        { category: 'fetch', data: { url: 'https://x.cu/a?token=1', body: '{"p":1}' } },
      ],
    });
    expect(event.user).toBeUndefined();
    expect(event.extra).toBeUndefined();
    expect(event.message).toBe('fallo para [email]');
    expect(event.request).toEqual({
      url: 'https://www.kmcero.cu/api/transfermovil/pay-session',
      headers: { 'content-type': 'json' },
    });
    expect(event.exception?.values?.[0].value).toBe('carnet [id] inválido');
    expect(event.breadcrumbs).toEqual([{ category: 'fetch', data: { url: 'https://x.cu/a' } }]);
  });
});

describe('helpers', () => {
  it('stripQuery quita query y fragmento', () => {
    expect(stripQuery('https://a.cu/p?x=1#y')).toBe('https://a.cu/p');
    expect(stripQuery('https://a.cu/p')).toBe('https://a.cu/p');
  });

  it('descarta breadcrumbs de consola', () => {
    expect(scrubBreadcrumb({ category: 'console', message: 'x' })).toBeNull();
  });
});
