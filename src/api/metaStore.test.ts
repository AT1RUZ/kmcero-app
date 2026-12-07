import { randomBytes } from 'crypto';

import { getLegacyAliasTransportKey } from '../security/crypto/transportKey';
import { wrapW0With } from '../security/crypto/w0Core';
import {
  MetaError,
  decodeMetaPayload,
  isRotationActive,
  resolveMetaKey,
  resolveMetaOpName,
  resolveMetaPath,
} from './metaStore';

const nodeRandom = (n: number) => new Uint8Array(randomBytes(n));
const TEST_TRANSPORT_KEY = getLegacyAliasTransportKey();

function buildMetaP(meta: unknown, key = TEST_TRANSPORT_KEY): string {
  return wrapW0With(JSON.stringify(meta), key, { randomBytes: nodeRandom });
}

const rotatedMeta = {
  v: '80123',
  exp: Date.now() + 3_600_000,
  ops: ['xa1', 'xb2', 'xc3', 'xd4'],
  paths: ['s0', 's1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9'],
  po: [3, 7, 1, 0, 9, 2, 5, 4, 8, 6],
  keys: ['k0', 'k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'k9', 'k10', 'k11'],
  sk: ['z'],
  wk: 'abcdef',
  wv: '80123',
};

describe('meta bootstrap', () => {
  it('descifra un meta construido localmente con la clave de transporte y resuelve po[]/ops[]/keys[]', () => {
    const meta = decodeMetaPayload(buildMetaP(rotatedMeta), TEST_TRANSPORT_KEY);
    expect(isRotationActive(meta)).toBe(true);
    expect(meta.exp).toBe(rotatedMeta.exp);
    expect(resolveMetaPath(meta, 'attestGet')).toBe('/api/client/s3');
    expect(resolveMetaPath(meta, 'attestPost')).toBe('/api/client/s7');
    expect(resolveMetaPath(meta, 'sync')).toBe('/api/client/s1');
    expect(resolveMetaPath(meta, 'captcha')).toBe('/api/client/s5');
    expect(resolveMetaPath(meta, 'graphql')).toBe('/api/client/s6');
    expect(resolveMetaPath(meta, 'meta')).toBe('/api/client/meta');
    expect(resolveMetaOpName(meta, 'login')).toBe('xa1');
    expect(resolveMetaOpName(meta, 'addToCart')).toBe('xc3');
    expect(resolveMetaKey(meta, 'nonce')).toBe('k3');
    expect(resolveMetaKey(meta, 'dp')).toBe('k4');
  });

  it('sin rotación (sin wk) usa rutas, operaciones y claves canónicas', () => {
    const meta = decodeMetaPayload(buildMetaP({ v: '1', exp: Date.now() + 60_000 }), TEST_TRANSPORT_KEY);
    expect(isRotationActive(meta)).toBe(false);
    expect(resolveMetaPath(meta, 'attestGet')).toBe('/api/client/attest');
    expect(resolveMetaPath(meta, 'humanPassRenew')).toBe('/api/human-pass/renew');
    expect(resolveMetaPath(meta, 'graphql')).toBe('/api/graphql');
    expect(resolveMetaOpName(meta, 'login')).toBe('x9f2a');
    expect(resolveMetaKey(meta, 'app')).toBe('a');
  });

  it('falla con otra clave de transporte', () => {
    const p = buildMetaP(rotatedMeta, 'otra-clave-de-transporte');
    expect(() => decodeMetaPayload(p, TEST_TRANSPORT_KEY)).toThrow(MetaError);
  });

  it('valida exp y la permutación', () => {
    expect(() => decodeMetaPayload(buildMetaP({ ...rotatedMeta, exp: 'mañana' }), TEST_TRANSPORT_KEY)).toThrow(/exp/);
    expect(() => decodeMetaPayload(buildMetaP({ ...rotatedMeta, po: [0, 1, 2] }), TEST_TRANSPORT_KEY)).toThrow(
      MetaError,
    );
    expect(() =>
      decodeMetaPayload(buildMetaP({ ...rotatedMeta, po: [3, 7, 1, 0, 42, 2, 5, 4, 8, 6] }), TEST_TRANSPORT_KEY),
    ).toThrow(MetaError);
  });

  it('rechaza sobres que no son w0', () => {
    expect(() => decodeMetaPayload('no-es-w0', TEST_TRANSPORT_KEY)).toThrow(MetaError);
  });

  it('mensaje claro si falta la clave de transporte en production', () => {
    const savedApp = process.env.APP_ENV;
    const savedExpo = process.env.EXPO_PUBLIC_APP_ENV;
    const savedKey = process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY;
    process.env.APP_ENV = 'production';
    delete process.env.EXPO_PUBLIC_APP_ENV;
    delete process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY;
    expect(() => decodeMetaPayload(buildMetaP(rotatedMeta))).toThrow(/EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY/);
    if (savedApp === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = savedApp;
    if (savedExpo === undefined) delete process.env.EXPO_PUBLIC_APP_ENV;
    else process.env.EXPO_PUBLIC_APP_ENV = savedExpo;
    if (savedKey === undefined) delete process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY;
    else process.env.EXPO_PUBLIC_TRANSPORT_BOOTSTRAP_KEY = savedKey;
  });
});
