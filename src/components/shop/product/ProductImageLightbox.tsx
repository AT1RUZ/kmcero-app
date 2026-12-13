import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MediaImage } from '../../ui/MediaImage';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { useTheme } from '../../../theme/ThemeProvider';
import { fonts } from '../../../theme/typography';
import { spacing } from '../../../theme/spacing';

type Props = {
  visible: boolean;
  uris: (string | null)[];
  initialIndex?: number;
  /** Se llama al cerrar; `finalIndex` es la imagen visible en el lightbox. */
  onClose: (finalIndex: number) => void;
  testID?: string;
};

type GalleryScroll = {
  scrollTo: (opts: { x?: number; y?: number; animated?: boolean }) => void;
};

/**
 * Lightbox fullscreen para fotos de producto.
 * Swipe horizontal entre imágenes; pinch-zoom vía ScrollView (iOS).
 * Sin gesture-handler/reanimated en deps → sin pinch nativo en Android.
 */
export function ProductImageLightbox({
  visible,
  uris,
  initialIndex = 0,
  onClose,
  testID = 'product-image-lightbox',
}: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const screenW = Dimensions.get('window').width;
  const screenH = Dimensions.get('window').height;
  const [index, setIndex] = useState(initialIndex);
  const indexRef = useRef(initialIndex);
  const scrollRef = useRef<GalleryScroll | null>(null);
  const multi = uris.length > 1;

  useEffect(() => {
    if (!visible) return;
    const clamped = Math.max(0, Math.min(uris.length - 1, initialIndex));
    indexRef.current = clamped;
    setIndex(clamped);
    // Esperar al layout del Modal antes de posicionar.
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ x: clamped * screenW, animated: false });
    });
    // Solo al abrir: no reaccionar a cambios de initialIndex mientras está visible.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional open-only sync
  }, [visible, screenW, uris.length]);

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (screenW <= 0) return;
      const next = Math.max(
        0,
        Math.min(uris.length - 1, Math.round(e.nativeEvent.contentOffset.x / screenW)),
      );
      indexRef.current = next;
      setIndex(next);
    },
    [screenW, uris.length],
  );

  const handleClose = useCallback(() => {
    onClose(indexRef.current);
  }, [onClose]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      presentationStyle="fullScreen"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View style={styles.root} testID={testID}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.header}>
            <Text style={styles.counter} testID={`${testID}-counter`}>
              {uris.length > 0 ? `${index + 1} / ${uris.length}` : '0 / 0'}
            </Text>
            <Pressable
              style={styles.closeBtn}
              onPress={handleClose}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={t('common_close')}
              testID={`${testID}-close`}
            >
              <Ionicons name="close" size={24} color={colors.white} />
            </Pressable>
          </View>

          <Animated.ScrollView
            ref={(node) => {
              scrollRef.current = node as GalleryScroll | null;
            }}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onMomentumScrollEnd}
            scrollEnabled={multi}
            style={styles.pager}
          >
            {uris.map((uri, i) => (
              <View key={`lb-${i}`} style={[styles.page, { width: screenW }]}>
                <ScrollView
                  style={styles.zoomScroll}
                  contentContainerStyle={styles.zoomContent}
                  maximumZoomScale={Platform.OS === 'ios' ? 3 : 1}
                  minimumZoomScale={1}
                  centerContent
                  bouncesZoom
                  showsHorizontalScrollIndicator={false}
                  showsVerticalScrollIndicator={false}
                >
                  <MediaImage
                    uri={uri}
                    placeholder={require('../../../../assets/brand/placeholder2.webp')}
                    style={[styles.image, { width: screenW, height: screenH * 0.7 }]}
                    resizeMode="contain"
                  />
                </ScrollView>
              </View>
            ))}
          </Animated.ScrollView>

          {multi ? (
            <View style={styles.dots} testID={`${testID}-dots`}>
              {uris.map((_, i) => (
                <View
                  key={`lb-dot-${i}`}
                  style={[styles.dot, i === index ? styles.dotActive : null]}
                />
              ))}
            </View>
          ) : null}
        </SafeAreaView>
      </View>
    </Modal>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.black,
    },
    safe: {
      flex: 1,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
    counter: {
      color: colors.white,
      fontFamily: fonts.medium,
      fontSize: 14,
      opacity: 0.85,
    },
    closeBtn: {
      width: 40,
      height: 40,
      borderRadius: radius.full,
      backgroundColor: 'rgba(255,255,255,0.18)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    pager: {
      flex: 1,
    },
    page: {
      flex: 1,
      justifyContent: 'center',
    },
    zoomScroll: {
      flex: 1,
    },
    zoomContent: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    image: {
      backgroundColor: 'transparent',
    },
    dots: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
      paddingBottom: spacing.md,
      paddingTop: spacing.sm,
    },
    dot: {
      width: 7,
      height: 7,
      borderRadius: radius.full,
      backgroundColor: 'rgba(255,255,255,0.4)',
    },
    dotActive: {
      backgroundColor: colors.accent,
      width: 18,
    },
  });
}
