import type { ProductView } from '../../products/index.js';
import { needsIdentification, toWork, type OrderItem } from './order-item.js';

const version = (name: string, price: number | null, active = true) => ({
  name,
  price,
  quoteOnly: price === null,
  active,
  summary: '',
  description: '',
  note: null,
  facts: [],
});
const product = (
  questions: ProductView['questions'],
  over: Partial<ProductView['versions']> = {},
): ProductView => ({
  id: 'p1',
  category: 'CROWN',
  questions,
  material: null,
  aestheticLevel: null,
  position: null,
  hasPhoto: false,
  versions: {
    DOCTOR: version('Corona doctor', 255_000),
    DENTAL_TECHNICIAN: version('Corona técnico', 100_000),
    PUBLIC: version('Corona', null),
    ...over,
  },
});
const item = (over: Partial<OrderItem> = {}): OrderItem => ({
  productId: 'p1',
  teeth: [11, 21],
  quantity: 1,
  color: 'VITA A2',
  answers: { mounting: 'TOOTH' },
  price: 255_000,
  ...over,
});

describe('a cart item as a work', () => {
  it('takes the name and price of the client’s own list, one piece per tooth', () => {
    expect(toWork(item(), product('CROWN'), 'DOCTOR')).toEqual({
      ok: true,
      priceChanged: false,
      work: {
        workType: 'Corona doctor',
        pieces: 2,
        teeth: '11,21',
        color: 'VITA A2',
        answers: { mounting: 'TOOTH' },
        unitPrice: 255_000,
      },
    });
    expect(
      toWork(item({ teeth: [11, 11] }), product('CROWN'), 'DENTAL_TECHNICIAN'),
    ).toMatchObject({
      priceChanged: true,
      work: { workType: 'Corona técnico', pieces: 1, unitPrice: 100_000 },
    });
  });

  it('counts supports by the quantity asked, never fewer than their teeth', () => {
    const two = item({ teeth: [12], quantity: 2 });
    expect(toWork(two, product('SUPPORT'), 'DOCTOR')).toMatchObject({
      work: { pieces: 2, teeth: '12' },
    });
    expect(toWork(item(), product('SUPPORT'), 'DOCTOR')).toMatchObject({
      code: 'SUPPORTS_MISMATCH',
    });
  });

  it('what waits for the design goes without teeth and to quote', () => {
    const waiting = item({
      teeth: [],
      price: null,
      color: null,
      answers: { waitsForDesign: true },
    });
    for (const questions of ['SUPPORT', 'GINGIVA'] as const) {
      expect(toWork(waiting, product(questions), 'DOCTOR')).toMatchObject({
        priceChanged: false,
        work: {
          pieces: 1,
          teeth: null,
          unitPrice: null,
          answers: { waitsForDesign: true },
        },
      });
    }
    // Una corona no puede esperar: sin dientes no hay trabajo, y con ellos se cobra.
    expect(toWork(waiting, product('CROWN'), 'DOCTOR')).toMatchObject({
      code: 'TEETH_REQUIRED',
    });
    const crown = toWork(
      { ...waiting, teeth: [11] },
      product('CROWN'),
      'DOCTOR',
    );
    expect(crown).toMatchObject({
      priceChanged: true,
      work: { unitPrice: 255_000, answers: null },
    });
  });

  it('the additional gum is charged per tooth', () => {
    expect(toWork(item(), product('GINGIVA'), 'DOCTOR')).toMatchObject({
      work: { pieces: 2, teeth: '11,21', unitPrice: 255_000 },
    });
  });

  it('a service goes by quantity, without teeth, and may be to quote', () => {
    const service = product('IMPLANT_PARTS', {
      DOCTOR: version('Abutment', null),
    });
    expect(
      toWork(item({ quantity: 3, price: null }), service, 'DOCTOR'),
    ).toMatchObject({
      priceChanged: false,
      work: { pieces: 3, teeth: null, unitPrice: null },
    });
  });

  it('an abutment and a service on teeth are one per tooth', () => {
    for (const questions of [
      'ABUTMENT',
      'ABUTMENT_COLOR',
      'TOOTH_SERVICE',
    ] as const) {
      expect(toWork(item(), product(questions), 'DOCTOR')).toMatchObject({
        work: { pieces: 2, teeth: '11,21' },
      });
      expect(
        toWork(item({ teeth: [] }), product(questions), 'DOCTOR'),
      ).toMatchObject({ code: 'TEETH_REQUIRED' });
    }
  });

  it('refuses what is not offered to that client, and works without teeth', () => {
    const off = product('CROWN', { DOCTOR: version('Corona', 1, false) });
    for (const p of [undefined, off, product('CROWN', { DOCTOR: null })]) {
      expect(toWork(item(), p, 'DOCTOR')).toMatchObject({
        code: 'PRODUCT_NOT_OFFERED',
      });
    }
    expect(
      toWork(item({ teeth: [] }), product('TOOTH'), 'DOCTOR'),
    ).toMatchObject({ code: 'TEETH_REQUIRED' });
  });

  it('only scanning a patient needs their identification', () => {
    expect(needsIdentification([product('CROWN'), undefined])).toBe(false);
    expect(needsIdentification([product('PATIENT_SCAN')])).toBe(true);
  });
});
