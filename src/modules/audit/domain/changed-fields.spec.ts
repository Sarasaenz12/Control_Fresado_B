import { diffFields } from './changed-fields.js';

describe('diffFields', () => {
  it('keeps only the fields that really change, before and after', () => {
    expect(
      diffFields(
        { name: 'A', active: true, minStock: 3 },
        { name: 'B', active: true, minStock: undefined },
      ),
    ).toEqual({ before: { name: 'A' }, after: { name: 'B' } });
  });
  it('treats a field set to null as a change from its value', () => {
    expect(diffFields({ code: 'X1' }, { code: null })).toEqual({
      before: { code: 'X1' },
      after: { code: null },
    });
  });
  it('is empty when nothing changes', () => {
    expect(diffFields({ a: 1 }, { a: 1 })).toEqual({ before: {}, after: {} });
  });
});
