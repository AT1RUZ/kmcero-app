/**
 * Tokens de color alineados a paleta oklch web (C22).
 * Fuente: docs/guias/v0.1.0/07-i18n-theme-assets.md ← tienda globals.css (:root / .dark).
 * Hex aproximado (RN sin oklch universal).
 *
 * C11: consumidores deben usar `useTheme().colors` (o createStyles(colors)).
 * `colors` alias = light — solo compat / bootstrap (App loader) y ownership ajeno
 * (ShopHeader, notifs, orders, addresses) hasta su barrido.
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

/** Light ← oklch `:root` (hex aproximado). */
export const lightColors: ColorTokens = {
  background: '#F9FAFB', // oklch(0.985 0.002 247)
  foreground: '#04070F', // oklch(0.13 0.02 265)
  card: '#FFFFFF', // oklch(1 0 0)
  cardForeground: '#04070F',
  primary: '#04070F',
  primaryForeground: '#F9FAFB',
  secondary: '#EFF2F5', // oklch(0.96 0.005 247)
  secondaryForeground: '#04070F',
  muted: '#E9EBEE', // oklch(0.94 0.005 247)
  mutedForeground: '#505561', // oklch(0.45 0.02 265)
  accent: '#FE9A00', // oklch(0.769 0.188 70.08) — dorado/ámbar marca
  accentForeground: '#FFFFFF',
  destructive: '#E7000B', // oklch(0.577 0.245 27.325)
  destructiveForeground: '#FAFAFA',
  border: '#DBDEE1', // oklch(0.90 0.005 247)
  input: '#DBDEE1',
  ring: '#B15600', // oklch(0.55 0.18 70.08)
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.55)',
  overlayLight: 'rgba(4,7,15,0.15)',
  cardGlass: 'rgba(249,250,251,0.92)',
  success: '#16A34A',
  warning: '#B15600',
  star: '#FACC15',
  starEmpty: '#D1D5DB',
  emerald: '#047857',
};

/** Dark ← oklch `.dark` (hex aproximado); accent marca igual. */
export const darkColors: ColorTokens = {
  background: '#04070F', // oklch(0.13 0.02 265)
  foreground: '#ECEFF2', // oklch(0.95 0.005 247)
  card: '#0B0F18', // oklch(0.17 0.02 265)
  cardForeground: '#ECEFF2',
  primary: '#ECEFF2',
  primaryForeground: '#04070F',
  secondary: '#161B24', // ≈ muted dark (sin token secondary en tabla dark)
  secondaryForeground: '#ECEFF2',
  muted: '#161B24', // oklch(0.22 0.02 265)
  mutedForeground: '#8C8F95', // oklch(0.65 0.01 265)
  accent: '#FE9A00', // mismo accent oklch
  accentForeground: '#04070F', // oklch(0.13 0.02 265)
  destructive: '#82181A', // oklch(0.396 0.141 25.723)
  destructiveForeground: '#FAFAFA',
  border: '#1D222B', // oklch(0.25 0.02 265)
  input: '#1D222B',
  ring: '#C16600', // oklch(0.60 0.18 70.08)
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.65)',
  overlayLight: 'rgba(4,7,15,0.45)',
  cardGlass: 'rgba(11,15,24,0.92)',
  success: '#22C55E',
  warning: '#FE9A00',
  star: '#FACC15',
  starEmpty: '#4B5563',
  emerald: '#34D399',
};

/** Alias light (imports estáticos existentes — C11 gap). */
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
