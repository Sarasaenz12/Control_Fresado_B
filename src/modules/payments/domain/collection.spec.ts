import { collectionsOf } from './collection.js';

describe('collectionsOf', () => {
  it('groups what is owed by status', () => {
    expect(collectionsOf({ status: 'PENDING', toReturn: 0 }, false)).toEqual([
      'OWED',
      'PENDING',
    ]);
    expect(collectionsOf({ status: 'PARTIAL', toReturn: 0 }, false)).toEqual([
      'OWED',
      'PARTIAL',
    ]);
    expect(collectionsOf({ status: 'PAID', toReturn: 0 }, false)).toEqual([
      'PAID',
    ]);
  });
  it('lists what must be given back, also from cancelled orders', () => {
    expect(collectionsOf({ status: 'PAID', toReturn: 5 }, false)).toEqual([
      'PAID',
      'REFUND',
    ]);
    expect(collectionsOf({ status: 'PARTIAL', toReturn: 5 }, true)).toEqual([
      'REFUND',
    ]);
    expect(collectionsOf({ status: 'PENDING', toReturn: 0 }, true)).toEqual([]);
  });
});
