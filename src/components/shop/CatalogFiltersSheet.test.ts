import { catalogFiltersActive, catalogFiltersCount } from './CatalogFiltersSheet';

describe('catalogFiltersActive', () => {
  it('detecta filtros activos', () => {
    expect(catalogFiltersActive({ categorySlugs: [], brands: [], ratings: [] })).toBe(false);
    expect(catalogFiltersActive({ categorySlugs: [], brands: ['X'], ratings: [] })).toBe(true);
    expect(
      catalogFiltersActive({ categorySlugs: ['fruta'], brands: [], ratings: [] }),
    ).toBe(true);
    expect(
      catalogFiltersActive({ categorySlugs: [], brands: [], ratings: [4], minPrice: 1 }),
    ).toBe(true);
  });
});

describe('catalogFiltersCount', () => {
  it('cuenta criterios activos', () => {
    expect(catalogFiltersCount({ categorySlugs: [], brands: [], ratings: [] })).toBe(0);
    expect(
      catalogFiltersCount({ categorySlugs: ['a', 'b'], brands: ['T'], ratings: [4] }),
    ).toBe(4);
    expect(
      catalogFiltersCount({
        categorySlugs: [],
        brands: [],
        ratings: [],
        minPrice: 1,
        maxPrice: 10,
      }),
    ).toBe(1);
  });
});
