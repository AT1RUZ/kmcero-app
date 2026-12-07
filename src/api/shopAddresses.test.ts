import { isCubanIdCardFormat } from './addressValidation';

describe('isCubanIdCardFormat', () => {
  it('acepta 11 dígitos', () => {
    expect(isCubanIdCardFormat('85010112345')).toBe(true);
  });

  it('rechaza longitudes incorrectas', () => {
    expect(isCubanIdCardFormat('123')).toBe(false);
    expect(isCubanIdCardFormat('850101123456')).toBe(false);
  });

  it('ignora no-dígitos al contar', () => {
    expect(isCubanIdCardFormat('8501-0112-345')).toBe(true);
  });
});
