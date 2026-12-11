import { darkColors, lightColors, colorsForScheme, colors } from './colors';
import { fonts } from './typography';
import { resolveScheme } from './ThemeProvider';

/** Accent oklch(0.769 0.188 70.08) → hex aproximado (C22). */
const ACCENT_OKLCH_HEX = '#FE9A00';

describe('P4 theme tokens (C10/C22)', () => {
  it('colors alias remains light for static imports', () => {
    expect(colors).toBe(lightColors);
    expect(colors.accent).toBe(ACCENT_OKLCH_HEX);
  });

  it('C22 light/dark palettes map oklch web accent and core surfaces', () => {
    expect(lightColors.accent).toBe(ACCENT_OKLCH_HEX);
    expect(darkColors.accent).toBe(ACCENT_OKLCH_HEX);
    expect(lightColors.background).toBe('#F9FAFB');
    expect(lightColors.foreground).toBe('#04070F');
    expect(lightColors.primary).toBe('#04070F');
    expect(lightColors.destructive).toBe('#E7000B');
    expect(lightColors.ring).toBe('#B15600');
    expect(darkColors.background).toBe('#04070F');
    expect(darkColors.foreground).toBe('#ECEFF2');
    expect(darkColors.card).toBe('#0B0F18');
    expect(darkColors.accentForeground).toBe('#04070F');
    expect(darkColors.destructive).toBe('#82181A');
    expect(darkColors.ring).toBe('#C16600');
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

  it('resolveScheme honors preference and system (C10 default system)', () => {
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
