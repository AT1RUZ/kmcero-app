/**
 * Cabeceras anti-poison (06 §10.1 / 01 §2.1): UA híbrido + Sec-Fetch-* + sec-ch-ua.
 */

import {
  BROWSER_HEADERS,
  FORBIDDEN_USER_AGENT_TOKENS,
  OFFICIAL_APP_UA,
  OFFICIAL_USER_AGENT,
  buildHeaders,
  isValidOfficialUserAgent,
} from './config';

describe('headers oficiales', () => {
  it('UA contiene Chrome + OFFICIAL_APP_UA y no tokens bloqueados', () => {
    expect(OFFICIAL_USER_AGENT).toContain('Chrome/');
    expect(OFFICIAL_USER_AGENT).toContain(OFFICIAL_APP_UA);
    expect(isValidOfficialUserAgent(OFFICIAL_USER_AGENT)).toBe(true);
    for (const token of FORBIDDEN_USER_AGENT_TOKENS) {
      expect(OFFICIAL_USER_AGENT.toLowerCase()).not.toContain(token);
    }
  });

  it('buildHeaders incluye Sec-Fetch-* y sec-ch-ua obligatorios', () => {
    const h = buildHeaders({ json: true });
    expect(h['User-Agent']).toBe(OFFICIAL_USER_AGENT);
    expect(h['Sec-Fetch-Dest']).toBe(BROWSER_HEADERS['Sec-Fetch-Dest']);
    expect(h['Sec-Fetch-Mode']).toBe(BROWSER_HEADERS['Sec-Fetch-Mode']);
    expect(h['Sec-Fetch-Site']).toBe(BROWSER_HEADERS['Sec-Fetch-Site']);
    expect(h['sec-ch-ua']).toBe(BROWSER_HEADERS['sec-ch-ua']);
    expect(h['sec-ch-ua-mobile']).toBe(BROWSER_HEADERS['sec-ch-ua-mobile']);
    expect(h['Content-Type']).toBe('application/json');
  });

  it('adjunta Authorization / x-dp / x-cs sin alterar el UA', () => {
    const h = buildHeaders({
      jwt: 'jwt-test',
      devicePass: 'dp-test',
      humanPass: 'cs-test',
    });
    expect(h.Authorization).toBe('Bearer jwt-test');
    expect(h['x-dp']).toBe('dp-test');
    expect(h['x-cs']).toBe('cs-test');
    expect(h['User-Agent']).toBe(OFFICIAL_USER_AGENT);
  });

  it('rechaza UAs con okhttp/Dart o sin token oficial', () => {
    expect(isValidOfficialUserAgent('okhttp/4.12.0')).toBe(false);
    expect(isValidOfficialUserAgent('Dart/3.0 (dart:io)')).toBe(false);
    expect(isValidOfficialUserAgent('Mozilla/5.0 Chrome/124')).toBe(false);
  });
});
