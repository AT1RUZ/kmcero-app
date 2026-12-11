import { darkColors, lightColors, colorsForScheme, colors } from './colors';
import { fonts } from './typography';
import { resolveScheme } from './ThemeProvider';

describe('P3 theme tokens', () => {
  it('colors alias remains light for static imports', () => {
    expect(colors).toBe(lightColors);
    expect(colors.accent).toBe('#FE6E00');
  });

  it('dark and light share the same token keys', () => {
    const lightKeys = Object.keys(lightColors).sort();
    const darkKeys = Object.keys(darkColors).sort();
    expect(darkKeys).toEqual(lightKeys);
  });

  it('colorsForScheme picks the right palette', () => {
    expect(colorsForScheme('light').background).toBe(lightColors.background);
    expect(colorsForScheme('dark').background).toBe(darkColors.background);
    expect(colorsForScheme('dark').accent).toBe(lightColors.accent);
  });

  it('resolveScheme honors preference and system', () => {
    expect(resolveScheme('light', 'dark')).toBe('light');
    expect(resolveScheme('dark', 'light')).toBe('dark');
    expect(resolveScheme('system', 'dark')).toBe('dark');
    expect(resolveScheme('system', 'light')).toBe('light');
    expect(resolveScheme('system', null)).toBe('light');
  });

  it('UI fonts are Geist; brand is Molgan', () => {
    expect(fonts.regular).toMatch(/^Geist_/);
    expect(fonts.medium).toMatch(/^Geist_/);
    expect(fonts.semibold).toMatch(/^Geist_/);
    expect(fonts.bold).toMatch(/^Geist_/);
    expect(fonts.brand).toBe('Molgan_400Regular');
    expect(JSON.stringify(fonts)).not.toMatch(/Exo/);
  });
});
