import { useTheme } from '../../../theme/ThemeProvider';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  Animated,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { resolveMediaUrl } from '../../../api/shop';
import { MediaImage } from '../../ui/MediaImage';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { spacing } from '../../../theme/spacing';
import { ProductImageLightbox } from './ProductImageLightbox';

type Props = {
  images: string[];
  testID?: string;
};

const DOT_IDLE = 7;
const DOT_ACTIVE = 22;

type GalleryScroll = {
  scrollTo: (opts: { x?: number; y?: number; animated?: boolean }) => void;
};

function GalleryDot({
  index,
  pageWidth,
  scrollX,
  activeColor,
}: {
  index: number;
  pageWidth: number;
  scrollX: Animated.Value;
  activeColor: string;
}) {
  const inputRange = [
    (index - 1) * pageWidth,
    index * pageWidth,
    (index + 1) * pageWidth,
  ];
  const width = scrollX.interpolate({
    inputRange,
    outputRange: [DOT_IDLE, DOT_ACTIVE, DOT_IDLE],
    extrapolate: 'clamp',
  });
  const opacity = scrollX.interpolate({
    inputRange,
    outputRange: [0.45, 1, 0.45],
    extrapolate: 'clamp',
  });
  const backgroundColor = scrollX.interpolate({
    inputRange,
    outputRange: ['#FFFFFF', activeColor, '#FFFFFF'],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      style={[
        stylesDot.dot,
        {
          width,
          opacity,
          backgroundColor,
        },
      ]}
    />
  );
}

const stylesDot = StyleSheet.create({
  dot: {
    height: DOT_IDLE,
    borderRadius: radius.full,
  },
});

export function ProductImageGallery({ images, testID = 'product-gallery' }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const scrollX = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<GalleryScroll | null>(null);

  const uris = images.length > 0 ? images.map((img) => resolveMediaUrl(img)) : [null];
  const multi = uris.length > 1;

  const onMomentumScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (width <= 0) return;
      const next = Math.round(e.nativeEvent.contentOffset.x / width);
      setIndex(Math.max(0, Math.min(uris.length - 1, next)));
    },
    [uris.length, width],
  );

  const goTo = useCallback(
    (next: number) => {
      if (width <= 0) return;
      const clamped = Math.max(0, Math.min(uris.length - 1, next));
      setIndex(clamped);
      scrollRef.current?.scrollTo({ x: clamped * width, animated: true });
    },
    [uris.length, width],
  );

  return (
    <View
      style={styles.wrap}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w > 0 && w !== width) setWidth(w);
      }}
      testID={testID}
    >
      <Animated.ScrollView
        ref={(node) => {
          scrollRef.current = node as GalleryScroll | null;
        }}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: false,
        })}
        scrollEventThrottle={16}
        onMomentumScrollEnd={onMomentumScrollEnd}
        scrollEnabled={multi && width > 0}
        style={styles.scroll}
      >
        {uris.map((uri, i) => (
          <MediaImage
            key={`img-${i}`}
            uri={uri}
            placeholder={require('../../../../assets/brand/placeholder2.webp')}
            style={[styles.image, width > 0 ? { width } : styles.imageFallback]}
            resizeMode="cover"
          />
        ))}
      </Animated.ScrollView>

      <Pressable
        style={styles.expandBtn}
        onPress={() => setLightboxOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t('product_modal_gallery_expand')}
        testID={`${testID}-expand`}
      >
        <Ionicons name="expand-outline" size={18} color={colors.foreground} />
      </Pressable>

      {multi ? (
        <>
          <Pressable
            style={[styles.chevron, styles.chevronLeft]}
            onPress={() => goTo(index - 1)}
            disabled={index <= 0}
            accessibilityRole="button"
            accessibilityLabel={t('product_modal_gallery_prev')}
            testID={`${testID}-prev`}
          >
            <Ionicons
              name="chevron-back"
              size={18}
              color={index <= 0 ? colors.mutedForeground : colors.foreground}
            />
          </Pressable>
          <Pressable
            style={[styles.chevron, styles.chevronRight]}
            onPress={() => goTo(index + 1)}
            disabled={index >= uris.length - 1}
            accessibilityRole="button"
            accessibilityLabel={t('product_modal_gallery_next')}
            testID={`${testID}-next`}
          >
            <Ionicons
              name="chevron-forward"
              size={18}
              color={index >= uris.length - 1 ? colors.mutedForeground : colors.foreground}
            />
          </Pressable>
          {width > 0 ? (
            <View style={styles.dots} testID={`${testID}-dots`}>
              {uris.map((_, i) => (
                <GalleryDot
                  key={`dot-${i}`}
                  index={i}
                  pageWidth={width}
                  scrollX={scrollX}
                  activeColor={colors.accent}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : null}

      <ProductImageLightbox
        visible={lightboxOpen}
        uris={uris}
        initialIndex={index}
        onClose={(finalIndex) => {
          setLightboxOpen(false);
          if (finalIndex !== index) goTo(finalIndex);
        }}
        testID={`${testID}-lightbox`}
      />
    </View>
  );
}

function createStyles(colors: ColorTokens) {
  return StyleSheet.create({
    wrap: {
      width: '100%',
      marginBottom: spacing.md,
      borderRadius: radius.lg,
      overflow: 'hidden',
      backgroundColor: colors.secondary,
    },
    scroll: {
      width: '100%',
    },
    image: {
      height: 220,
    },
    imageFallback: {
      width: '100%',
    },
    expandBtn: {
      position: 'absolute',
      bottom: 8,
      right: 8,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
      opacity: 0.94,
      zIndex: 2,
    },
    chevron: {
      position: 'absolute',
      top: '50%',
      marginTop: -18,
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.card,
      alignItems: 'center',
      justifyContent: 'center',
      opacity: 0.92,
    },
    chevronLeft: { left: 8 },
    chevronRight: { right: 8 },
    dots: {
      position: 'absolute',
      bottom: 10,
      left: 0,
      right: 0,
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 6,
    },
  });
}
