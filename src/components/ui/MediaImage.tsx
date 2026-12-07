import React, { useEffect, useState } from 'react';
import { Image, type ImageProps, type ImageSourcePropType } from 'react-native';
import { mediaImageSource, toMediaThumbnailUrl } from '../../api/media';

type Props = Omit<ImageProps, 'source'> & {
  /** URL absoluta (ya resuelta con `resolveMediaUrl`) o null para el placeholder. */
  uri: string | null;
  placeholder: ImageSourcePropType;
  /** Pide `.thumb.webp` (listados); si falla, cae al original. */
  thumbnail?: boolean;
};

/** `<Image>` de `/api/media/` con UA oficial (sin okhttp) y miniatura opcional. */
export function MediaImage({ uri, placeholder, thumbnail = false, onError, ...rest }: Props) {
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [uri]);

  if (!uri) return <Image {...rest} source={placeholder} />;

  const wantThumb = thumbnail && !thumbFailed;
  const finalUri = wantThumb ? toMediaThumbnailUrl(uri) : uri;

  return (
    <Image
      {...rest}
      source={mediaImageSource(finalUri)}
      onError={(e) => {
        if (wantThumb && finalUri !== uri) setThumbFailed(true);
        onError?.(e);
      }}
    />
  );
}
