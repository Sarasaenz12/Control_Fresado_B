import { isLowStock } from './stock.js';

describe('isLowStock', () => {
  it('is low only when available discs are fewer than the minimum', () => {
    expect(isLowStock(2, 3)).toBe(true);
    expect(isLowStock(3, 3)).toBe(false);
    expect(isLowStock(10, 3)).toBe(false);
  });

  it('never warns when the reference has no minimum', () => {
    expect(isLowStock(0, null)).toBe(false);
  });

  it('warns at zero available when a minimum is set', () => {
    expect(isLowStock(0, 1)).toBe(true);
  });
});
