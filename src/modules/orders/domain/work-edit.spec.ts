import { describeWork, editSummary } from './work-edit.js';

const work = {
  workType: 'Corona',
  pieces: 2,
  teeth: '11,21',
  color: 'A1',
};

describe('describeWork', () => {
  it('says the whole work in one line, without what is not known', () => {
    expect(describeWork(work)).toBe(
      'Corona · 2 piezas · dientes 11,21 · color A1',
    );
    expect(describeWork({ ...work, pieces: 1, teeth: null, color: null })).toBe(
      'Corona · 1 pieza',
    );
  });
});

describe('editSummary', () => {
  it('lists only what changed', () => {
    expect(editSummary(work, { ...work, color: 'A2' })).toBe('color: A1 → A2');
    expect(
      editSummary(work, {
        workType: 'Carilla',
        pieces: 3,
        teeth: null,
        color: 'A1',
      }),
    ).toBe('trabajo: Corona → Carilla, piezas: 2 → 3, dientes: 11,21 → —');
  });

  it('is empty when nothing changed', () => {
    expect(editSummary(work, { ...work })).toBe('');
  });
});
