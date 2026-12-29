import { orderProgress } from './order-progress.js';

describe('orderProgress', () => {
  it('goes as far as its slowest work', () => {
    expect(orderProgress(['DELIVERED', 'READY'])).toBe('READY');
    expect(orderProgress(['DELIVERED', 'DELIVERED'])).toBe('DELIVERED');
    expect(orderProgress(['RECEIVED', 'RECEIVED'])).toBe('RECEIVED');
  });

  it('is in production as soon as one work has started', () => {
    expect(orderProgress(['RECEIVED', 'READY'])).toBe('IN_PRODUCTION');
  });

  it('has no state when every work was rejected', () => {
    expect(orderProgress([])).toBeNull();
  });
});
