import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocale, setLocale as applyLocale, type LocaleCode } from './index';

const STORAGE_KEY = '@kmcero/locale';

type LocaleContextValue = {
  locale: LocaleCode;
  setLocale: (next: LocaleCode) => void;
  ready: boolean;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

function isLocaleCode(value: string | null): value is LocaleCode {
  return value === 'es' || value === 'en';
}

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<LocaleCode>(() => getLocale());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        if (!cancelled && isLocaleCode(raw)) {
          applyLocale(raw);
          setLocaleState(raw);
        }
      } catch {
        // preferencia por defecto (dispositivo)
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const setLocalePreference = useCallback((next: LocaleCode) => {
    applyLocale(next);
    setLocaleState(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  }, []);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale: setLocalePreference,
      ready,
    }),
    [locale, setLocalePreference, ready],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used within LocaleProvider');
  }
  return ctx;
}

/** Seguro fuera de provider (p. ej. tests): locale actual del módulo. */
export function useLocaleOptional(): LocaleContextValue | null {
  return useContext(LocaleContext);
}
