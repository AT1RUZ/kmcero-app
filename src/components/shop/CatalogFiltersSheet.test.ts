import { catalogFiltersActive } from './CatalogFiltersSheet';

describe('catalogFiltersActive', () => {
  it('detecta filtros vacíos y activos', () => {
    expect(catalogFiltersActive({ brands: [], ratings: [] })).toBe(false);
    expect(catalogFiltersActive({ brands: ['X'], ratings: [] })).toBe(true);
    expect(catalogFiltersActive({ brands: [], ratings: [4], minPrice: 1 })).toBe(true);
  });
});
