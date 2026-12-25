/**
 * Overlays a pantalla completa dentro de la ventana principal (Android).
 *
 * `Modal` de React Native abre un `Dialog` aparte: en Android el teclado de ese
 * diálogo no emite `keyboardDidShow`/`keyboardDidHide` a la ventana principal y,
 * con edge-to-edge, el diálogo tampoco se redimensiona con `adjustResize`; los
 * modales con formulario quedaban tapados por el teclado. Dibujarlos como
 * overlay en la raíz de la app mantiene el campo y los eventos de teclado en la
 * ventana principal. En iOS se sigue usando el `Modal` nativo.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';

type OverlayEntry = { id: number; node: ReactNode };

type ModalOverlayActions = {
  /** Monta o actualiza el overlay `id` (estable mientras el modal está abierto). */
  mount: (id: number, node: ReactNode) => void;
  unmount: (id: number) => void;
};

const ModalOverlayActionsContext = createContext<ModalOverlayActions | null>(null);
const ModalOverlayEntriesContext = createContext<OverlayEntry[]>([]);

export function ModalOverlayProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<OverlayEntry[]>([]);

  const mount = useCallback((id: number, node: ReactNode) => {
    setEntries((prev) => {
      const index = prev.findIndex((entry) => entry.id === id);
      if (index === -1) return [...prev, { id, node }];
      if (prev[index].node === node) return prev;
      const next = prev.slice();
      next[index] = { id, node };
      return next;
    });
  }, []);

  const unmount = useCallback((id: number) => {
    setEntries((prev) =>
      prev.some((entry) => entry.id === id)
        ? prev.filter((entry) => entry.id !== id)
        : prev,
    );
  }, []);

  const actions = useMemo(() => ({ mount, unmount }), [mount, unmount]);

  return (
    <ModalOverlayActionsContext.Provider value={actions}>
      <ModalOverlayEntriesContext.Provider value={entries}>
        {children}
      </ModalOverlayEntriesContext.Provider>
    </ModalOverlayActionsContext.Provider>
  );
}

/** Acciones estables para montar/actualizar/quitar un overlay. */
export function useModalOverlayActions(): ModalOverlayActions | null {
  return useContext(ModalOverlayActionsContext);
}

/** Renderiza los overlays encima del contenido (hijo de la raíz de la app). */
export function ModalOverlayHost() {
  const entries = useContext(ModalOverlayEntriesContext);
  if (entries.length === 0) return null;
  return (
    <>
      {entries.map((entry) => (
        <View key={entry.id} pointerEvents="box-none" style={StyleSheet.absoluteFill}>
          {entry.node}
        </View>
      ))}
    </>
  );
}
