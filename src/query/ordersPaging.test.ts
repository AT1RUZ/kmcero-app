import {
  getOrdersNextOffset,
  getOrdersPageLimit,
  ORDERS_FIRST_PAGE_SIZE,
  ORDERS_NEXT_PAGE_SIZE,
} from './ordersPaging';

describe('orders paging (first 4, then +3)', () => {
  it('usa 4 en la primera página y 3 después', () => {
    expect(ORDERS_FIRST_PAGE_SIZE).toBe(4);
    expect(ORDERS_NEXT_PAGE_SIZE).toBe(3);
    expect(getOrdersPageLimit(0)).toBe(4);
    expect(getOrdersPageLimit(4)).toBe(3);
    expect(getOrdersPageLimit(7)).toBe(3);
  });

  it('getOrdersNextOffset avanza 0→4→7→10 y corta si la página no viene llena', () => {
    expect(getOrdersNextOffset(4, 0)).toBe(4);
    expect(getOrdersNextOffset(3, 4)).toBe(7);
    expect(getOrdersNextOffset(3, 7)).toBe(10);

    expect(getOrdersNextOffset(3, 0)).toBeUndefined();
    expect(getOrdersNextOffset(2, 4)).toBeUndefined();
    expect(getOrdersNextOffset(0, 0)).toBeUndefined();
  });
});
