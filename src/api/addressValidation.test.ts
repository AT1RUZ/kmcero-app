import { isCubanIdCardFormat, isCubanMobilePhone, normalizeCubanMobilePhone } from './addressValidation';

describe('addressValidation phone CU', () => {
  it('acepta móvil de 8 dígitos empezando por 5', () => {
    expect(normalizeCubanMobilePhone('52345678')).toBe('52345678');
    expect(normalizeCubanMobilePhone('5 234 5678')).toBe('52345678');
    expect(isCubanMobilePhone('51234567')).toBe(true);
  });

  it('acepta prefijo país 53 / +53', () => {
    expect(normalizeCubanMobilePhone('5351234567')).toBe('51234567');
    expect(normalizeCubanMobilePhone('+53 5 1234567')).toBe('51234567');
  });

  it('rechaza fijos u otros formatos', () => {
    expect(normalizeCubanMobilePhone('71234567')).toBeNull();
    expect(normalizeCubanMobilePhone('123')).toBeNull();
    expect(normalizeCubanMobilePhone('')).toBeNull();
    expect(isCubanMobilePhone('555')).toBe(false);
  });

  it('valida carnet de 11 dígitos', () => {
    expect(isCubanIdCardFormat('85010112345')).toBe(true);
    expect(isCubanIdCardFormat('8501011234')).toBe(false);
  });
});
