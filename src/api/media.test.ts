import { API_BASE_URL } from './config';
import { MEDIA_IMAGE_HEADERS, mediaImageSource, toMediaThumbnailUrl } from './media';

describe('media', () => {
  it('miniatura .thumb.webp solo para /api/media/', () => {
    expect(toMediaThumbnailUrl(`${API_BASE_URL}/api/media/products/abc.jpg`)).toBe(
      `${API_BASE_URL}/api/media/products/abc.thumb.webp`,
    );
    expect(toMediaThumbnailUrl(`${API_BASE_URL}/api/media/products/abc.png?v=2`)).toBe(
      `${API_BASE_URL}/api/media/products/abc.thumb.webp?v=2`,
    );
    expect(toMediaThumbnailUrl(`${API_BASE_URL}/api/media/products/abc.thumb.webp`)).toBe(
      `${API_BASE_URL}/api/media/products/abc.thumb.webp`,
    );
    expect(toMediaThumbnailUrl('https://cdn.example.com/a.jpg')).toBe('https://cdn.example.com/a.jpg');
  });

  it('adjunta UA oficial sin tokens solo hacia el backend', () => {
    const own = mediaImageSource(`${API_BASE_URL}/api/media/a.jpg`);
    expect(own.headers?.['User-Agent']).toBe(MEDIA_IMAGE_HEADERS['User-Agent']);
    expect(own.headers?.['User-Agent']?.toLowerCase()).not.toContain('okhttp');
    expect(own.headers).not.toHaveProperty('Authorization');
    expect(own.headers).not.toHaveProperty('x-dp');
    expect(own.headers).not.toHaveProperty('x-cs');
    expect(mediaImageSource('https://cdn.example.com/a.jpg').headers).toBeUndefined();
  });
});
