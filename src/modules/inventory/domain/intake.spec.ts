import { findItemsProblem, normalizeInvoiceNumber } from './intake.js';

describe('normalizeInvoiceNumber', () => {
  it('trims, collapses spaces and upper-cases so the same invoice is always the same text', () => {
    expect(normalizeInvoiceNumber('  fe  1234 ')).toBe('FE 1234');
    expect(normalizeInvoiceNumber('FE-0099')).toBe('FE-0099');
  });
});

describe('findItemsProblem', () => {
  const ok = [
    { referenceId: 'r1', quantity: 5 },
    { referenceId: 'r2', quantity: 1 },
  ];

  it('accepts one or more lines with positive whole quantities and different references', () => {
    expect(findItemsProblem(ok)).toBeNull();
  });

  it.each([
    ['no lines', [], 'INTAKE_EMPTY'],
    ['zero quantity', [{ referenceId: 'r1', quantity: 0 }], 'INVALID_QUANTITY'],
    [
      'negative quantity',
      [{ referenceId: 'r1', quantity: -2 }],
      'INVALID_QUANTITY',
    ],
    [
      'fractional quantity',
      [{ referenceId: 'r1', quantity: 1.5 }],
      'INVALID_QUANTITY',
    ],
    [
      'the same reference twice',
      [
        { referenceId: 'r1', quantity: 1 },
        { referenceId: 'r1', quantity: 2 },
      ],
      'DUPLICATE_REFERENCE',
    ],
  ])('rejects %s with %s', (_name, items, code) => {
    expect(findItemsProblem(items)).toMatchObject({ code });
  });
});
