/**
 * Tokens de color (paridad visual con handoff / brand KM CERO).
 * Light = base histórica; dark = tokens P3.3.
 * `colors` permanece = light por compatibilidad con imports estáticos.
 */

export type ColorTokens = {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;
  border: string;
  input: string;
  ring: string;
  white: string;
  black: string;
  overlay: string;
  overlayLight: string;
  cardGlass: string;
  success: string;
  warning: string;
  star: string;
  starEmpty: string;
  emerald: string;
};

export const lightColors: ColorTokens = {
  background: '#F8F9FB',
  foreground: '#1A1B2E',
  card: '#FFFFFF',
  cardForeground: '#1A1B2E',
  primary: '#1A1B2E',
  primaryForeground: '#F8F9FB',
  secondary: '#F0F2F5',
  secondaryForeground: '#1A1B2E',
  muted: '#EBEDF0',
  mutedForeground: '#6B6D80',
  accent: '#FE6E00',
  accentForeground: '#FFFFFF',
  destructive: '#C43C2C',
  destructiveForeground: '#FAFAFA',
  border: '#E2E5EA',
  input: '#E2E5EA',
  ring: '#D97706',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.55)',
  overlayLight: 'rgba(26,27,46,0.15)',
  cardGlass: 'rgba(248,249,251,0.92)',
  success: '#16A34A',
  warning: '#D97706',
  star: '#FACC15',
  starEmpty: '#D1D5DB',
  emerald: '#047857',
};

/** Dark: contraste WCAG razonable; accent brand intacto. */
export const darkColors: ColorTokens = {
  background: '#0F1018',
  foreground: '#F2F3F7',
  card: '#1A1B2E',
  cardForeground: '#F2F3F7',
  primary: '#F2F3F7',
  primaryForeground: '#1A1B2E',
  secondary: '#24263A',
  secondaryForeground: '#F2F3F7',
  muted: '#2A2C40',
  mutedForeground: '#A0A3B5',
  accent: '#FE6E00',
  accentForeground: '#FFFFFF',
  destructive: '#E05A4C',
  destructiveForeground: '#FAFAFA',
  border: '#34364C',
  input: '#34364C',
  ring: '#FE6E00',
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.65)',
  overlayLight: 'rgba(15,16,24,0.45)',
  cardGlass: 'rgba(26,27,46,0.92)',
  success: '#22C55E',
  warning: '#F59E0B',
  star: '#FACC15',
  starEmpty: '#4B5563',
  emerald: '#34D399',
};

/** Alias light (imports estáticos existentes). */
export const colors: ColorTokens = lightColors;

export const radius = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 14,
  full: 9999,
} as const;

export function colorsForScheme(scheme: 'light' | 'dark'): ColorTokens {
  return scheme === 'dark' ? darkColors : lightColors;
}
