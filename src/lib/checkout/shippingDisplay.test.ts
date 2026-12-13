import { setLocaleForTests } from '../../i18n';
import {
  checkoutLineShippingSuffix,
  checkoutTotalsShippingValue,
  formatShippingCostLabel,
  hasShippingCostInfo,
} from './shippingDisplay';

describe('shippingDisplay', () => {
  beforeEach(() => setLocaleForTests('es'));
  afterEach(() => setLocaleForTests(null));

  it('detecta info de coste y formatea gratis / precio', () => {
    expect(hasShippingCostInfo({ freeShipping: true })).toBe(true);
    expect(hasShippingCostInfo({ shippingPrice: 0 })).toBe(true);
    expect(hasShippingCostInfo({ shippingPrice: 4.5 })).toBe(true);
    expect(hasShippingCostInfo({})).toBe(false);

    expect(formatShippingCostLabel({ freeShipping: true })).toBe('Gratis');
    expect(formatShippingCostLabel({ shippingPrice: 0 })).toBe('Gratis');
    expect(formatShippingCostLabel({ shippingPrice: 5 })).toMatch(/5/);
    expect(formatShippingCostLabel({})).toBeNull();
  });

  it('sufijo de línea y total de checkout', () => {
    expect(checkoutLineShippingSuffix({ shippingPrice: 3 })).toMatch(/3/);
    expect(checkoutLineShippingSuffix({ freeShipping: true })).toMatch(/Gratis/i);
    expect(checkoutLineShippingSuffix({})).toMatch(/Envío/i);

    expect(checkoutTotalsShippingValue(0, true)).toBe('Gratis');
    expect(checkoutTotalsShippingValue(0, false)).toMatch(/0/);
    expect(checkoutTotalsShippingValue(4, true)).toMatch(/4/);
  });
});
