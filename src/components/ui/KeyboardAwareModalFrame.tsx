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
 * - escucha la altura real del teclado (`keyboardDidShow/Hide` en Android,
 *   `keyboardWillShow/Hide` en iOS) sin depender de `screenY`;
 * - compara la altura medida del contenedor con la referencia sin teclado para
 *   detectar si la ventana ya se encogió por `adjustResize` y aplica como
 *   padding inferior solo la parte del teclado que aún se superpone;
 * - da a la tarjeta un `maxHeight` numérico; el `ScrollView` interior solo
 *   hace scroll cuando el contenido no cabe en el área visible.
 */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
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

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      setLayoutHeight(0);
      setBaselineHeight(0);
      return undefined;
    }
    // Si el modal se abre con el teclado ya visible no habrá un nuevo evento didShow.
    setKeyboardHeight(currentKeyboardHeight());

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = (event: KeyboardEvent) => {
      const height = Math.max(0, Number(event?.endCoordinates?.height) || 0);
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

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const height = Math.max(0, event.nativeEvent.layout.height);
      setLayoutHeight(height);
      // Referencia sin teclado: solo se actualiza mientras el teclado no ocupa
      // la ventana (con `adjustResize` el alto se encoge al abrir el teclado).
      if (keyboardHeight === 0 && height > 0) {
        setBaselineHeight((prev) => (height > prev ? height : prev));
      }
    },
    [keyboardHeight],
  );

  const safeTop = Math.max(0, insets.top);
  const safeBottom = Math.max(0, insets.bottom);
  const effectiveHeight = layoutHeight > 0 ? layoutHeight : windowHeight;
  // Altura de referencia del contenedor sin teclado: la ventana (en
  // edge-to-edge el overlay ocupa la ventana completa) o la mayor altura
  // observada sin teclado.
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
  const availableCardHeight = Math.max(0, effectiveHeight - topPad - bottomPad);

  const styles = StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: spacing.lg,
      paddingTop: topPad,
      paddingBottom: bottomPad,
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.xl,
      width: '100%',
      maxWidth: 520,
      overflow: 'hidden',
      maxHeight: availableCardHeight > 0 ? availableCardHeight : undefined,
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 1,
      maxHeight: availableCardHeight > 0 ? availableCardHeight : undefined,
    },
  });

  const frame = (
    <View style={styles.backdrop} onLayout={handleLayout}>
      <View style={[styles.card, cardStyle]} testID={cardTestID}>
        <ScrollView
          style={styles.scroll}
          keyboardShouldPersistTaps="handled"
          bounces={false}
          contentContainerStyle={contentContainerStyle}
        >
          {children}
        </ScrollView>
      </View>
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
