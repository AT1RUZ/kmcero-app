import { useTheme } from '../../../theme/ThemeProvider';
import React, { useCallback, useState, useMemo } from 'react';
import {
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { resolveMediaUrl } from '../../../api/shop';
import { MediaImage } from '../../ui/MediaImage';
import { t } from '../../../i18n';
import { type ColorTokens, radius } from '../../../theme/colors';
import { spacing } from '../../../theme/spacing';

type Props = {
  images: string[];
  testID?: string;
};

type GalleryScroll = {
  scrollTo: (opts: { x?: number; y?: number; animated?: boolean }) => void;
};

export function ProductImageGallery({ images, testID = 'product-gallery' }: Props) {
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const scrollRef = React.useRef<GalleryScroll | null>(null);

  const uris = images.length > 0 ? images.map((img) => resolveMediaUrl(img)) : [null];
  const multi = uris.length > 1;

  const onScrollEnd = useCallback(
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
      <ScrollView
        ref={(node) => {
          scrollRef.current = node as GalleryScroll | null;
        }}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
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
      </ScrollView>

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
          <View style={styles.dots} testID={`${testID}-dots`}>
            {uris.map((_, i) => (
              <View
                key={`dot-${i}`}
                style={[styles.dot, i === index ? styles.dotActive : null]}
              />
            ))}
          </View>
        </>
      ) : null}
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
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  dotActive: {
    backgroundColor: colors.card,
    width: 8,
    height: 8,
    borderRadius: 4,
  },
});
}
