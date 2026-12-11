import { CATALOG_SKELETON_COUNT } from './CatalogProductSkeleton';

describe('CatalogProductSkeleton (C15)', () => {
  it('usa un conteo par compatible con grid de 2 columnas y rango 7–10', () => {
    expect(CATALOG_SKELETON_COUNT % 2).toBe(0);
    expect(CATALOG_SKELETON_COUNT).toBeGreaterThanOrEqual(7);
    expect(CATALOG_SKELETON_COUNT).toBeLessThanOrEqual(10);
  });
});
