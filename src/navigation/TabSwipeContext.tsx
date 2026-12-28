import React, { createContext, useContext, useMemo } from 'react';

type TabSwipeLock = {
  /** Bloquea temporalmente el swipe entre pestañas (p. ej. carrusel horizontal). */
  lock: () => void;
  unlock: () => void;
};

const NOOP_LOCK: TabSwipeLock = {
  lock: () => undefined,
  unlock: () => undefined,
};

const TabSwipeLockContext = createContext<TabSwipeLock>(NOOP_LOCK);

export function TabSwipeLockProvider({
  lock,
  unlock,
  children,
}: {
  lock: () => void;
  unlock: () => void;
  children: React.ReactNode;
}) {
  const value = useMemo(() => ({ lock, unlock }), [lock, unlock]);
  return <TabSwipeLockContext.Provider value={value}>{children}</TabSwipeLockContext.Provider>;
}

/** Permite a un scroll horizontal dentro de una tab ceder el gesto a su control. */
export function useTabSwipeLock(): TabSwipeLock {
  return useContext(TabSwipeLockContext);
}
