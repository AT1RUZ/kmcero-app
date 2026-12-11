import {
  SHOP_SORT_OPTIONS,
  shopSortLabelKey,
  type ShopSortBy,
} from './SortDropdown';

describe('SortDropdown (C8)', () => {
  it('expone las 4 opciones de sort en orden web', () => {
    expect(SHOP_SORT_OPTIONS.map((o) => o.value)).toEqual([
      'featured',
      'price-low',
      'price-high',
      'newest',
    ]);
  });

  it('shopSortLabelKey usa claves shop_sort_*', () => {
    const keys: Record<ShopSortBy, string> = {
      featured: shopSortLabelKey('featured'),
      'price-low': shopSortLabelKey('price-low'),
      'price-high': shopSortLabelKey('price-high'),
      newest: shopSortLabelKey('newest'),
    };
    expect(keys).toEqual({
      featured: 'shop_sort_featured',
      'price-low': 'shop_sort_price_low',
      'price-high': 'shop_sort_price_high',
      newest: 'shop_sort_newest',
    });
  });
});
