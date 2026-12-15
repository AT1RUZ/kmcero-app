import { checkMinVersion, parsePolicyForTest } from './forceUpdate';

describe('checkMinVersion', () => {
  const prev = process.env.EXPO_PUBLIC_MIN_VERSION_CODE;

  afterEach(() => {
    if (prev === undefined) delete process.env.EXPO_PUBLIC_MIN_VERSION_CODE;
    else process.env.EXPO_PUBLIC_MIN_VERSION_CODE = prev;
  });

  it('no bloquea sin EXPO_PUBLIC_MIN_VERSION_CODE', () => {
    delete process.env.EXPO_PUBLIC_MIN_VERSION_CODE;
    const r = checkMinVersion();
    expect(r.hardBlock).toBe(false);
    expect(r.softWarn).toBe(false);
    expect(r.minCode).toBeNull();
    expect(r.source).toBe('none');
  });

  it('marca hardBlock si el code local es menor', () => {
    process.env.EXPO_PUBLIC_MIN_VERSION_CODE = '999999';
    const r = checkMinVersion();
    expect(r.hardBlock).toBe(true);
    expect(r.minCode).toBe(999999);
    expect(r.message).toContain('desactualizada');
    expect(r.source).toBe('local');
    expect(r.updateUrl).toBeTruthy();
  });

  it('no bloquea si el code local es mayor o igual', () => {
    process.env.EXPO_PUBLIC_MIN_VERSION_CODE = '1';
    const r = checkMinVersion();
    expect(r.hardBlock).toBe(false);
  });
});

describe('parsePolicyForTest (stub tipado GET /api/app/version)', () => {
  it('parsea política válida', () => {
    const p = parsePolicyForTest({
      minVersionCode: 5,
      latestVersionCode: 8,
      latestVersionName: '1.2.0',
      forceUpdate: true,
      updateUrl: 'https://www.kmcero.cu/app',
      message: 'Actualiza',
    });
    expect(p).toMatchObject({
      minVersionCode: 5,
      latestVersionCode: 8,
      latestVersionName: '1.2.0',
      forceUpdate: true,
      updateUrl: 'https://www.kmcero.cu/app',
      message: 'Actualiza',
    });
  });

  it('rechaza cuerpo inválido', () => {
    expect(parsePolicyForTest(null)).toBeNull();
    expect(parsePolicyForTest({})).toBeNull();
    expect(parsePolicyForTest({ minVersionCode: 0 })).toBeNull();
  });
});
