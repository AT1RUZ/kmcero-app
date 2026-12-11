import { LIST_SKELETON_DEFAULT_ROWS } from './ListSkeleton';

describe('ListSkeleton (C17)', () => {
  it('expone un conteo de filas razonable por defecto', () => {
    expect(LIST_SKELETON_DEFAULT_ROWS).toBeGreaterThanOrEqual(4);
    expect(LIST_SKELETON_DEFAULT_ROWS).toBeLessThanOrEqual(10);
  });
});
