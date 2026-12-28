import {
  findPhotoProblem,
  findPriceProblem,
  isQuoteOnly,
  normalizeVersion,
  versionChanges,
  type VersionContent,
} from './product.js';

const content = (over: Partial<VersionContent> = {}): VersionContent => ({
  name: 'Corona de prueba',
  summary: 'Frase',
  description: 'Descripción',
  note: null,
  facts: ['Material: zirconio'],
  price: 255000,
  active: true,
  ...over,
});

describe('findPriceProblem', () => {
  it('doctor and dental technician need a price or an explicit «A cotizar» (null)', () => {
    for (const audience of ['DOCTOR', 'DENTAL_TECHNICIAN'] as const) {
      expect(findPriceProblem(audience, 255000)).toBeNull();
      expect(findPriceProblem(audience, null)).toBeNull();
      expect(findPriceProblem(audience, undefined)?.code).toBe(
        'PRODUCT_PRICE_REQUIRED',
      );
    }
  });

  it('the public version never carries a price', () => {
    expect(findPriceProblem('PUBLIC', undefined)).toBeNull();
    expect(findPriceProblem('PUBLIC', 255000)?.code).toBe(
      'PRODUCT_PRICE_NOT_ALLOWED',
    );
  });
});

describe('isQuoteOnly', () => {
  it('is quote only when a priced audience has no fixed price', () => {
    expect(isQuoteOnly('DOCTOR', null)).toBe(true);
    expect(isQuoteOnly('DOCTOR', 255000)).toBe(false);
    expect(isQuoteOnly('PUBLIC', null)).toBe(false);
  });
});

describe('normalizeVersion', () => {
  it('collapses spaces in the name and compares it without case or accents', () => {
    const { key, name } = normalizeVersion({
      ...content({ name: '  Escáner   de  Modelo ' }),
    });
    expect(name).toBe('Escáner de Modelo');
    expect(key).toBe('escaner de modelo');
  });

  it('drops empty facts and stores an empty note as null', () => {
    const v = normalizeVersion(content({ note: '  ', facts: [' a ', ' '] }));
    expect(v.note).toBeNull();
    expect(v.facts).toEqual(['a']);
  });
});

describe('versionChanges (what the audit log keeps)', () => {
  it('a new version logs its texts and its first price', () => {
    expect(versionChanges('DOCTOR', null, content())).toEqual([
      {
        action: 'PRODUCT_VERSION_SAVED',
        before: null,
        after: {
          audience: 'DOCTOR',
          name: 'Corona de prueba',
          summary: 'Frase',
          description: 'Descripción',
          note: null,
          facts: ['Material: zirconio'],
          active: true,
        },
      },
      {
        action: 'PRODUCT_PRICE_CHANGED',
        before: null,
        after: { audience: 'DOCTOR', price: 255000 },
      },
    ]);
  });

  it('changing only the price logs only the price, before and after', () => {
    expect(
      versionChanges('DOCTOR', content(), content({ price: 270000 })),
    ).toEqual([
      {
        action: 'PRODUCT_PRICE_CHANGED',
        before: { audience: 'DOCTOR', price: 255000 },
        after: { audience: 'DOCTOR', price: 270000 },
      },
    ]);
  });

  it('changing a text logs only what changed', () => {
    expect(
      versionChanges('DOCTOR', content(), content({ active: false })),
    ).toEqual([
      {
        action: 'PRODUCT_VERSION_SAVED',
        before: { audience: 'DOCTOR', active: true },
        after: { audience: 'DOCTOR', active: false },
      },
    ]);
  });

  it('saving the same content logs nothing', () => {
    expect(versionChanges('DOCTOR', content(), content())).toEqual([]);
  });

  it('the public version has no price history', () => {
    const changes = versionChanges('PUBLIC', null, content({ price: null }));
    expect(changes.map((c) => c.action)).toEqual(['PRODUCT_VERSION_SAVED']);
  });
});

describe('findPhotoProblem', () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  it('accepts PNG and JPEG within the limit', () => {
    expect(findPhotoProblem(png, 100)).toBeNull();
    expect(findPhotoProblem(Buffer.from([0xff, 0xd8, 0xff]), 100)).toBeNull();
  });

  it('refuses an empty file, one that is too large and one that is not an image', () => {
    expect(findPhotoProblem(Buffer.alloc(0), 100)?.code).toBe('PHOTO_EMPTY');
    expect(findPhotoProblem(png, 4)?.code).toBe('PHOTO_TOO_LARGE');
    expect(findPhotoProblem(Buffer.from('%PDF-1.7'), 100)?.code).toBe(
      'PHOTO_TYPE_INVALID',
    );
  });
});
