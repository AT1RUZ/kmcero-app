/**
 * Marco común para modales con formulario y teclado (captcha de login/registro,
 * renovación de humanPass y relogin automático).
 *
 * - En Android el contenido se dibuja como overlay en la raíz de la app
 *   (`ModalOverlayProvider`/`ModalOverlayHost`) en vez de un `Modal` nativo: el
 *   `Dialog` de `Modal` no recibe los eventos de teclado de la ventana
 *   principal y, con edge-to-edge, tampoco se redimensiona con `adjustResize`.
 * - En iOS se conserva el `Modal` nativo y `keyboardWillShow/Hide`.
 *
 * El backdrop ocupa toda la ventana y centra la tarjeta en el área visible:
 * - al abrir el modal con el teclado de otra pantalla aún visible, lo cierra
 *   para que la ventana no arranque encogida y la tarjeta no reciba dos veces
 *   el desplazamiento del teclado;
 * - escucha la altura real del teclado (`keyboardDidShow/Hide` en Android,
 *   `keyboardWillShow/Hide` en iOS) sin depender de `screenY`;
 * - compara la altura medida del contenedor con la mayor altura observada
 *   (referencia sin teclado) para detectar si la ventana ya se encogió por
 *   `adjustResize` y aplica como padding inferior solo la parte del teclado que
 *   aún se superpone;
 * - un único `ScrollView` exterior ocupa el área visible sobre el teclado: la
 *   tarjeta se centra si cabe y hace scroll (sin contenedores anidados) cuando
 *   el contenido no entra; al abrirse el teclado, si hay overflow, se lleva el
 *   scroll al final para dejar visibles el campo y los botones de acción.
 */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  BackHandler,
  Keyboard,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type KeyboardEvent,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { radius } from '../../theme/colors';
import { spacing } from '../../theme/spacing';
import { useTheme } from '../../theme/ThemeProvider';
import { useModalOverlayActions } from './ModalOverlayHost';

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  cardTestID?: string;
  cardStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
};

let nextOverlayId = 1;

function currentKeyboardHeight(): number {
  try {
    if (typeof Keyboard.isVisible === 'function' && Keyboard.isVisible()) {
      const metrics = typeof Keyboard.metrics === 'function' ? Keyboard.metrics() : null;
      return Math.max(0, Number(metrics?.height) || 0);
    }
  } catch {
    // Sin módulo de teclado (tests / plataforma sin teclado): 0.
  }
  return 0;
}

export function KeyboardAwareModalFrame({
  visible,
  onClose,
  children,
  cardTestID,
  cardStyle,
  contentContainerStyle,
}: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const overlayActions = useModalOverlayActions();
  const overlayIdRef = useRef<number | null>(null);
  if (overlayIdRef.current === null) overlayIdRef.current = nextOverlayId++;
  const overlayId = overlayIdRef.current;
  const useOverlay = Platform.OS === 'android' && overlayActions !== null;

  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [layoutHeight, setLayoutHeight] = useState(0);
  const [baselineHeight, setBaselineHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);

  const scrollRef = useRef<ScrollViewInstance>(null);
  const contentHeightRef = useRef(0);
  const revealedForKeyboardRef = useRef(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      setLayoutHeight(0);
      setBaselineHeight(0);
      setViewportHeight(0);
      contentHeightRef.current = 0;
      revealedForKeyboardRef.current = false;
      return undefined;
    }
    // Al abrir el modal desde un formulario (login, checkout, etc.) el teclado
    // anterior suele seguir visible: se cierra para que la ventana no arranque
    // encogida y la tarjeta no reciba dos veces el desplazamiento del teclado.
    if (currentKeyboardHeight() > 0) Keyboard.dismiss();
    setKeyboardHeight(0);
    revealedForKeyboardRef.current = false;

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = (event: KeyboardEvent) => {
      let height = Math.max(0, Number(event?.endCoordinates?.height) || 0);
      // Respaldo para ROMs que emiten el evento con altura 0 o incompleta.
      if (height === 0) height = currentKeyboardHeight();
      setKeyboardHeight(height);
    };
    const onHide = () => setKeyboardHeight(0);
    const showSub = Keyboard.addListener(showEvent, onShow);
    const hideSub = Keyboard.addListener(hideEvent, onHide);
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  // En Android el overlay in-app no tiene el `onRequestClose` del Modal nativo.
  useEffect(() => {
    if (!useOverlay || !visible) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onCloseRef.current();
      return true;
    });
    return () => sub.remove();
  }, [useOverlay, visible]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const height = Math.max(0, event.nativeEvent.layout.height);
    setLayoutHeight(height);
    // Referencia sin teclado: la mayor altura observada. Si el modal abre con
    // el teclado visible la primera medida puede ser la encogida; al cerrarse
    // el teclado la ventana recupera su altura y esta referencia se actualiza.
    if (height > 0) {
      setBaselineHeight((prev) => (height > prev ? height : prev));
    }
  }, []);

  const handleViewportLayout = useCallback((event: LayoutChangeEvent) => {
    setViewportHeight(Math.max(0, event.nativeEvent.layout.height));
  }, []);

  const handleContentSizeChange = useCallback(
    (_width: number, height: number) => {
      contentHeightRef.current = Math.max(0, height);
      if (keyboardHeight <= 0 || viewportHeight <= 0) return;
      if (contentHeightRef.current <= viewportHeight + 1) return;
      scrollRef.current?.scrollToEnd({ animated: false });
    },
    [keyboardHeight, viewportHeight],
  );

  // Al abrirse el teclado, si la tarjeta no cabe en el área visible, llevar el
  // scroll al final (input + botones) una sola vez por apertura.
  useEffect(() => {
    if (keyboardHeight <= 0) {
      revealedForKeyboardRef.current = false;
      return;
    }
    if (revealedForKeyboardRef.current) return;
    if (viewportHeight <= 0) return;
    if (contentHeightRef.current <= viewportHeight + 1) return;
    revealedForKeyboardRef.current = true;
    scrollRef.current?.scrollToEnd({ animated: false });
  }, [keyboardHeight, viewportHeight]);

  const safeTop = Math.max(0, insets.top);
  const safeBottom = Math.max(0, insets.bottom);
  // Altura de referencia del contenedor sin teclado: la ventana o la mayor
  // altura observada del backdrop (protege si `useWindowDimensions` también se
  // encoge con el teclado en algunos equipos).
  const baseline = Math.max(windowHeight, baselineHeight);
  const keyboardVisible = keyboardHeight > 0;
  // En Android `endCoordinates.height` ya descuenta la barra de navegación;
  // en edge-to-edge el IME también cubre esa franja.
  const imeCoverage = keyboardVisible
    ? keyboardHeight + (Platform.OS === 'android' ? safeBottom : 0)
    : 0;
  const resizedDelta =
    baseline > 0 && layoutHeight > 0 ? Math.max(0, baseline - layoutHeight) : 0;
  const keyboardOverlap = Math.max(0, imeCoverage - resizedDelta);

  const topPad = safeTop + spacing.md;
  const bottomPad = keyboardVisible
    ? keyboardOverlap + spacing.sm
    : safeBottom + spacing.md;

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: 'rgba(0,0,0,0.5)',
          paddingTop: topPad,
          paddingBottom: bottomPad,
        },
        scroll: {
          flex: 1,
        },
        scrollContent: {
          flexGrow: 1,
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: spacing.lg,
        },
        card: {
          backgroundColor: colors.card,
          borderRadius: radius.xl,
          width: '100%',
          maxWidth: 520,
          overflow: 'hidden',
        },
      }),
    [colors, topPad, bottomPad],
  );

  const frame = (
    <View style={styles.backdrop} onLayout={handleLayout}>
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        onLayout={handleViewportLayout}
        onContentSizeChange={handleContentSizeChange}
        keyboardShouldPersistTaps="handled"
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, cardStyle]} testID={cardTestID}>
          <View style={contentContainerStyle}>{children}</View>
        </View>
      </ScrollView>
    </View>
  );

  const frameRef = useRef<ReactNode>(null);
  frameRef.current = frame;

  useLayoutEffect(() => {
    if (!useOverlay || !visible) return;
    overlayActions?.mount(overlayId, frameRef.current);
  });

  useLayoutEffect(() => {
    if (!useOverlay || !visible) return undefined;
    return () => overlayActions?.unmount(overlayId);
  }, [useOverlay, visible, overlayId, overlayActions]);

  if (useOverlay) return null;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      {frame}
    </Modal>
  );
}
