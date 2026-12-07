/**
 * versionCode / versionName: el binario nativo manda (EAS autoIncrement + appVersionSource remote);
 * el env solo es fallback para web / Jest.
 */

import { resolveAppVersionCode, resolveAppVersionName } from './config';

describe('resolveAppVersionCode', () => {
  it('usa el versionCode nativo aunque el env diga otra cosa', () => {
    expect(resolveAppVersionCode('42', '1')).toBe(42);
    expect(resolveAppVersionCode(' 7 ', undefined)).toBe(7);
  });

  it('cae al env si no hay valor nativo (web / tests)', () => {
    expect(resolveAppVersionCode(null, '15')).toBe(15);
    expect(resolveAppVersionCode(undefined, '3')).toBe(3);
  });

  it('ignora valores nativos no numéricos o <= 0', () => {
    expect(resolveAppVersionCode('abc', '9')).toBe(9);
    expect(resolveAppVersionCode('0', '9')).toBe(9);
  });

  it('último recurso: 1', () => {
    expect(resolveAppVersionCode(null, undefined)).toBe(1);
    expect(resolveAppVersionCode(null, 'x')).toBe(1);
  });
});

describe('resolveAppVersionName', () => {
  it('prefiere el nativo, luego env, luego 1.0.0', () => {
    expect(resolveAppVersionName('2.3.4', '1.0.0')).toBe('2.3.4');
    expect(resolveAppVersionName(null, '1.1.0')).toBe('1.1.0');
    expect(resolveAppVersionName(null, undefined)).toBe('1.0.0');
  });
});
