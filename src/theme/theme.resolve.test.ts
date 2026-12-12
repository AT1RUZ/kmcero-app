import {
  darkColors,
  lightColors,
  colorsForScheme,
  colors,
  MaytechOrange,
  MaytechBackground,
  MaytechSurface,
  MaytechTextPrimary,
  MaytechTextSecondary,
  MaytechAccent,
  MaytechLightOrange,
} from './colors';
import { fonts } from './typography';
import { resolveScheme } from './ThemeProvider';

describe('P4 theme tokens (Maytech / despachador parity)', () => {
  it('colors alias remains light for static imports', () => {
    expect(colors).toBe(lightColors);
    expect(colors.accent).toBe(MaytechOrange);
  });

  it('light palette maps Maytech tokens into buyer ColorTokens', () => {
    expect(lightColors.accent).toBe(MaytechOrange);
    expect(lightColors.accentForeground).toBe('#FFFFFF');
    expect(lightColors.background).toBe(MaytechBackground);
    expect(lightColors.foreground).toBe(MaytechTextPrimary);
    expect(lightColors.card).toBe(MaytechSurface);
    expect(lightColors.primary).toBe(MaytechAccent);
    expect(lightColors.mutedForeground).toBe(MaytechTextSecondary);
    expect(lightColors.destructive).toBe('#B00020');
    expect(lightColors.ring).toBe(MaytechOrange);
  });

  it('dark palette maps Maytech dark surfaces and shared orange accent', () => {
    expect(darkColors.accent).toBe(MaytechOrange);
    expect(darkColors.accentForeground).toBe('#FFFFFF');
    expect(darkColors.background).toBe('#121212');
    expect(darkColors.foreground).toBe('#FFFFFF');
    expect(darkColors.card).toBe('#1E1E1E');
    expect(darkColors.primary).toBe('#E0E0E0');
    expect(darkColors.mutedForeground).toBe('#B0B0B0');
    expect(darkColors.destructive).toBe('#CF6679');
    expect(darkColors.ring).toBe(MaytechLightOrange);
    expect(darkColors.border).toBe('#424242');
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
