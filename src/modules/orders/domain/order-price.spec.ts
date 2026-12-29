import {
  autoUnits,
  countTeeth,
  findDiscountProblem,
  priceOrder,
  workPrice,
} from './order-price.js';
import type { Charge, ProcedureRecord } from './order.js';

const work = (
  charge: Partial<Charge> | null,
  over: Partial<ProcedureRecord> = {},
): ProcedureRecord => ({
  id: 'p',
  workType: 'Corona',
  pieces: 1,
  teeth: null,
  color: null,
  answers: null,
  authorization: 'AUTHORIZED',
  charge: charge && {
    unitPrice: null,
    toQuote: false,
    units: null,
    quoted: false,
    ...charge,
  },
  ...over,
});

describe('countTeeth', () => {
  it.each([
    ['11,12,13', 3],
    ['11 12 y 13', 3],
    ['11,11,12', 2], // repetido: es el mismo diente
    ['11-13', 2], // como el script: solo los escritos, un rango no se completa
    ['superior', 0],
    [null, 0],
  ])('%j → %i', (teeth, expected) => {
    expect(countTeeth(teeth)).toBe(expected);
  });
});

describe('autoUnits', () => {
  it('charges per written tooth, or per piece when the order does not say the teeth', () => {
    expect(autoUnits({ pieces: 1, teeth: '11,12,13' })).toBe(3);
    expect(autoUnits({ pieces: 4, teeth: null })).toBe(4);
  });

  it('charges each color of a two-color work', () => {
    const answers = { anodizing: '17 · Cian', secondAnodizing: '3 · Oro' };
    expect(autoUnits({ pieces: 2, teeth: '11,12', answers })).toBe(4);
    expect(autoUnits({ pieces: 3, teeth: null, answers })).toBe(6);
  });
});

describe('workPrice', () => {
  it('multiplies the unit price by the units', () => {
    expect(
      workPrice(work({ unitPrice: 100_000 }, { teeth: '11,12,13' })),
    ).toEqual({
      status: 'PRICED',
      unitPrice: 100_000,
      units: 3,
      amount: 300_000,
    });
  });
  it('a corrected quantity wins', () => {
    expect(
      workPrice(work({ unitPrice: 100_000, units: 2 }, { teeth: '11' })),
    ).toMatchObject({ units: 2, amount: 200_000 });
  });
  it('has no amount when it has to be quoted, by the catalog or by Camila', () => {
    const quote = { status: 'TO_QUOTE', amount: null };
    expect(workPrice(work({ toQuote: true }))).toMatchObject(quote);
    expect(
      workPrice(
        work({ unitPrice: 100_000 }, { authorization: 'PENDING_QUOTE' }),
      ),
    ).toMatchObject(quote);
  });
  it('says it has no price when nobody recorded one (old orders)', () => {
    expect(workPrice(work(null))).toMatchObject({
      status: 'NO_PRICE',
      amount: null,
    });
  });
});

describe('priceOrder', () => {
  const works = [
    work({ unitPrice: 100_000 }, { pieces: 2 }),
    work({ unitPrice: 100_000 }),
  ];
  it('adds the works, then Prime, and takes the discount off at the end', () => {
    expect(
      priceOrder('PRIME', works, { amount: 30_000, reason: 'Demora' }),
    ).toEqual({
      subtotal: 300_000,
      prime: 90_000,
      discount: { amount: 30_000, reason: 'Demora' },
      total: 360_000,
      toQuote: 0,
      unpriced: 0,
    });
  });
  it('a normal order has no surcharge', () => {
    expect(priceOrder('NORMAL', works, null)).toMatchObject({
      prime: 0,
      total: 300_000,
    });
  });
  it('rounds the surcharge to whole pesos', () => {
    expect(priceOrder('PRIME', [work({ unitPrice: 101 })], null)).toMatchObject(
      { prime: 30, total: 131 },
    );
  });
  it('leaves out rejected works and counts what is still to quote or has no price', () => {
    expect(
      priceOrder(
        'NORMAL',
        [
          ...works,
          work({ unitPrice: 900_000 }, { authorization: 'REJECTED' }),
          work({ toQuote: true }),
          work(null),
        ],
        null,
      ),
    ).toMatchObject({ total: 300_000, toQuote: 1, unpriced: 1 });
  });
  it('never goes below zero if works were removed after the discount', () => {
    expect(
      priceOrder('NORMAL', [], { amount: 30_000, reason: 'Demora' }).total,
    ).toBe(0);
  });
});

describe('findDiscountProblem', () => {
  const pricing = priceOrder('NORMAL', [work({ unitPrice: 100_000 })], null);
  it('allows up to the full value of the order', () => {
    expect(findDiscountProblem(pricing, 100_000)).toBeNull();
    expect(findDiscountProblem(pricing, 100_001)?.code).toBe(
      'DISCOUNT_TOO_HIGH',
    );
  });
});
