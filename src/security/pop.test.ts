import { createHash } from 'crypto';

import { NotImplementedError } from '../api/stubs';
import { buildBootstrapCanonical, buildEnrollCanonical, computeBootstrapMac } from './appKey';
import { buildPopCanonical, canonicalizePathAndQuery, nativePopSignerStub, signPopHeaders, type PopSigner } from './pop';
import { decodeDevicePassType } from './secureStorage';

const b64url = (s: string) => createHash('sha256').update(s, 'utf8').digest('base64url');

describe('PoP KM-CERO-POP/1', () => {
  it('ordena y codifica la query según RFC 3986', () => {
    expect(canonicalizePathAndQuery('/api/client/x1?purpose=login&a=b c&a=!')).toBe(
      '/api/client/x1?a=%21&a=b%20c&purpose=login',
    );
    expect(canonicalizePathAndQuery('/api/graphql')).toBe('/api/graphql');
  });

  it('construye el canonical de 9 líneas', () => {
    const canonical = buildPopCanonical({
      method: 'post',
      origin: 'https://www.kmcero.cu/',
      pathWithQuery: '/api/graphql',
      contentType: 'application/json; charset=utf-8',
      bodySha256: b64url('{}'),
      ts: '1700000000',
      nonce: 'abcdefghijklmnopqrstuvwx',
      dp: 'dp.jwt.value',
    });
    expect(canonical.split('\n')).toEqual([
      'KM-CERO-POP/1',
      'POST',
      'https://www.kmcero.cu',
      '/api/graphql',
      'application/json',
      b64url('{}'),
      '1700000000',
      'abcdefghijklmnopqrstuvwx',
      b64url('dp.jwt.value'),
    ]);
  });

  it('firma con el PopSigner inyectado y produce las 4 cabeceras', async () => {
    const signed: string[] = [];
    const signer: PopSigner = {
      isAvailable: () => true,
      signBase64Url: async (payload) => {
        signed.push(Buffer.from(payload).toString('utf8'));
        return 'firma-der-b64url';
      },
    };
    const headers = await signPopHeaders({
      method: 'GET',
      origin: 'https://www.kmcero.cu',
      pathWithQuery: '/api/client/x1?purpose=login',
      contentType: '',
      body: '',
      dp: 'dp',
      signer,
      nowMs: 1_700_000_000_500,
      nonce: 'n'.repeat(24),
    });
    expect(headers).toEqual({
      'x-dp-ts': '1700000000',
      'x-dp-nonce': 'n'.repeat(24),
      'x-dp-content-sha256': b64url(''),
      'x-dp-proof': 'firma-der-b64url',
    });
    expect(signed[0]!.split('\n')).toHaveLength(9);
  });

  it('el signer por defecto es un stub que exige el módulo nativo', async () => {
    expect(nativePopSignerStub.isAvailable()).toBe(false);
    await expect(nativePopSignerStub.signBase64Url(new Uint8Array())).rejects.toBeInstanceOf(NotImplementedError);
  });

  it('decodeDevicePassType lee claim t del x-dp sin verificar firma', () => {
    const payload = Buffer.from(JSON.stringify({ t: 4, exp: 9999999999 }), 'utf8').toString('base64url');
    const jwt = `hdr.${payload}.sig`;
    expect(decodeDevicePassType(jwt)).toBe(4);
    const t3 = Buffer.from(JSON.stringify({ t: 3 }), 'utf8').toString('base64url');
    expect(decodeDevicePassType(`a.${t3}.b`)).toBe(3);
    expect(decodeDevicePassType('not-a-jwt')).toBeNull();
  });
});

describe('canonicals app-key', () => {
  it('KM-CERO-ENROLL/1 y KM-CERO-BOOTSTRAP/1', () => {
    const enroll = buildEnrollCanonical({
      nonce: 'N',
      packageId: 'cu.cupet.isp.kmcerocliente',
      certSha256: 'AB'.repeat(32),
      versionCode: 10200,
      channel: 'direct',
      jkt: 'J'.repeat(43),
    });
    expect(enroll.split('\n')).toEqual([
      'KM-CERO-ENROLL/1',
      'N',
      'cu.cupet.isp.kmcerocliente',
      'ab'.repeat(32),
      '10200',
      'direct',
      'J'.repeat(43),
    ]);
    const bootstrap = buildBootstrapCanonical('apk-2026-08', enroll, 'SIG');
    expect(bootstrap.split('\n')).toEqual([
      'KM-CERO-BOOTSTRAP/1',
      'apk-2026-08',
      b64url(enroll),
      'SIG',
    ]);
    // Helper JS solo para tests / emergencia local; en prod el MAC sale del nativo.
    expect(computeBootstrapMac('test-secret', bootstrap)).toMatch(/^[A-Za-z0-9_-]+$/);
  });
});
