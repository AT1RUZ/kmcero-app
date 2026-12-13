/**
 * Tokens de color alineados a la paleta Maytech del despachador
 * (`kmcero-despachador/src/theme/colors.ts` — Color.kt / Theme.kt).
 *
 * C11: consumidores deben usar `useTheme().colors` (o createStyles(colors)).
 * `colors` alias = light — solo compat / bootstrap (App loader) y ownership ajeno
 * hasta su barrido.
 */

export const MaytechOrange = '#F77121';
export const MaytechLightOrange = '#FF9D66';
export const MaytechBackground = '#F2F2F2';
export const MaytechSurface = '#FFFFFF';
export const MaytechTextPrimary = '#1A1A1A';
export const MaytechTextSecondary = '#757575';
export const MaytechAccent = '#212121';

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

/** Light ← Maytech light (+ roles shadcn-like del buyer). */
export const lightColors: ColorTokens = {
  background: MaytechBackground,
  foreground: MaytechTextPrimary,
  card: MaytechSurface,
  cardForeground: MaytechTextPrimary,
  /** Botones / auth chrome: acento oscuro Maytech (no el naranja). */
  primary: MaytechAccent,
  primaryForeground: '#FFFFFF',
  secondary: '#E8E8E8',
  secondaryForeground: MaytechTextPrimary,
  muted: '#E0E0E0',
  mutedForeground: MaytechTextSecondary,
  /** Marca / BottomPill / CTAs naranja. */
  accent: MaytechOrange,
  accentForeground: '#FFFFFF',
  /** Rojo sólido de peligro (no burgundy Material / tint lavado). */
  destructive: '#DC2626',
  destructiveForeground: '#FFFFFF',
  border: '#E0E0E0',
  input: '#E0E0E0',
  ring: MaytechOrange,
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.55)',
  overlayLight: 'rgba(26,26,26,0.15)',
  cardGlass: 'rgba(255,255,255,0.92)',
  success: '#2E7D32',
  warning: '#F9A825',
  star: '#FACC15',
  starEmpty: '#D1D5DB',
  emerald: '#047857',
};

/**
 * Dark ← Maytech dark.
 * `accent` = mismo MaytechOrange (pill / chips); `card` = surface del indicador.
 */
export const darkColors: ColorTokens = {
  background: '#121212',
  foreground: '#FFFFFF',
  card: '#1E1E1E',
  cardForeground: '#FFFFFF',
  primary: '#E0E0E0',
  primaryForeground: '#121212',
  secondary: '#2A2A2A',
  secondaryForeground: '#FFFFFF',
  muted: '#2A2A2A',
  mutedForeground: '#B0B0B0',
  accent: MaytechOrange,
  accentForeground: '#FFFFFF',
  /** Rojo sólido en dark (evita el rosa Material #CF6679 apagado). */
  destructive: '#EF4444',
  destructiveForeground: '#FFFFFF',
  border: '#424242',
  input: '#424242',
  ring: MaytechLightOrange,
  white: '#FFFFFF',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.65)',
  overlayLight: 'rgba(18,18,18,0.45)',
  cardGlass: 'rgba(30,30,30,0.92)',
  success: '#81C784',
  warning: '#FFD54F',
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

/** Altura útil del BottomPill (64) + margen inferior mínimo (12). */
export const BOTTOM_PILL_HEIGHT = 64;
export const BOTTOM_PILL_MIN_INSET = 12;
/** Espacio típico bajo contenido / FAB sobre la pill flotante. */
export const BOTTOM_PILL_CONTENT_GAP = BOTTOM_PILL_HEIGHT + BOTTOM_PILL_MIN_INSET + 16;

export function colorsForScheme(scheme: 'light' | 'dark'): ColorTokens {
  return scheme === 'dark' ? darkColors : lightColors;
}
