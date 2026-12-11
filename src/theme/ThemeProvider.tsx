import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { Appearance, ColorSchemeName, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ColorTokens, colorsForScheme } from './colors';

/** C10: preferencia explícita; default en provider = `system`. */
export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedScheme = 'light' | 'dark';

const STORAGE_KEY = '@kmcero/theme-preference';

type ThemeContextValue = {
  preference: ThemePreference;
  resolved: ResolvedScheme;
  isDark: boolean;
  colors: ColorTokens;
  setPreference: (next: ThemePreference) => void;
  cyclePreference: () => void;
  ready: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function resolveScheme(
  preference: ThemePreference,
  system: ColorSchemeName | null | undefined,
): ResolvedScheme {
  if (preference === 'light' || preference === 'dark') return preference;
  return system === 'dark' ? 'dark' : 'light';
}

const CYCLE: ThemePreference[] = ['system', 'light', 'dark'];

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>('system');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!cancelled && (raw === 'light' || raw === 'dark' || raw === 'system')) {
          setPreferenceState(raw);
        }
      } catch {
        // preferencia por defecto
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const cyclePreference = useCallback(() => {
    setPreferenceState((prev) => {
      const idx = CYCLE.indexOf(prev);
      const next = CYCLE[(idx + 1) % CYCLE.length]!;
      void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
      return next;
    });
  }, []);

  const resolved = useMemo(
    () => resolveScheme(preference, systemScheme ?? Appearance.getColorScheme()),
    [preference, systemScheme],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolved,
      isDark: resolved === 'dark',
      colors: colorsForScheme(resolved),
      setPreference,
      cyclePreference,
      ready,
    }),
    [preference, resolved, setPreference, cyclePreference, ready],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}

/** Seguro fuera de provider (p. ej. tests / bootstrap): light. */
export function useThemeOptional(): ThemeContextValue | null {
  return useContext(ThemeContext);
}
