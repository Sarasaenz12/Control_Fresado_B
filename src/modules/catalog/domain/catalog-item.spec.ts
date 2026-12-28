import type { ProductView } from '../../products/index.js';
import {
  inCatalogOrder,
  isOffered,
  pricedItem,
  unpricedItem,
} from './catalog-item.js';

type Version = NonNullable<ProductView['versions']['DOCTOR']>;
const version = (over: Partial<Version> = {}): Version => ({
  name: 'Corona doctor',
  summary: 'Frase corta',
  description: 'Descripción',
  note: null,
  facts: ['Zirconia'],
  active: true,
  price: 255000,
  quoteOnly: false,
  ...over,
});
const product = (versions: Partial<ProductView['versions']>): ProductView => ({
  id: 'p1',
  category: 'CROWN',
  questions: 'CROWN',
  material: 'Zirconia',
  aestheticLevel: 4,
  position: 1,
  hasPhoto: true,
  versions: {
    DOCTOR: null,
    DENTAL_TECHNICIAN: null,
    PUBLIC: null,
    ...versions,
  },
});
const technician = version({ name: 'Corona técnico', price: 165000 });

describe('pricedItem', () => {
  it('shows each client the texts and price of their own list', () => {
    const crown = product({ DOCTOR: version(), DENTAL_TECHNICIAN: technician });
    expect(pricedItem(crown, 'DOCTOR')).toEqual({
      id: 'p1',
      category: 'CROWN',
      questions: 'CROWN',
      material: 'Zirconia',
      aestheticLevel: 4,
      hasPhoto: true,
      name: 'Corona doctor',
      summary: 'Frase corta',
      description: 'Descripción',
      note: null,
      facts: ['Zirconia'],
      price: 255000,
      quoteOnly: false,
    });
    expect(pricedItem(crown, 'DENTAL_TECHNICIAN')).toMatchObject({
      name: 'Corona técnico',
      price: 165000,
    });
  });

  it('hides what is not offered to that client', () => {
    const crown = product({
      DOCTOR: version({ active: false }),
      PUBLIC: version(),
    });
    expect(pricedItem(crown, 'DOCTOR')).toBeNull();
    expect(pricedItem(crown, 'DENTAL_TECHNICIAN')).toBeNull();
  });
});

describe('unpricedItem', () => {
  it('shows the version for patients and never a price', () => {
    const {
      price: _,
      quoteOnly: __,
      ...patients
    } = version({ name: 'Corona' });
    const item = unpricedItem(product({ DOCTOR: version(), PUBLIC: patients }));
    expect(item).toMatchObject({ name: 'Corona', summary: 'Frase corta' });
    for (const hidden of ['price', 'quoteOnly', 'active', 'position'])
      expect(item).not.toHaveProperty(hidden);
  });

  it('hides what has no version for patients', () => {
    expect(unpricedItem(product({ DOCTOR: version() }))).toBeNull();
  });
});

it('isOffered: someone can see it', () => {
  expect(isOffered(product({ DENTAL_TECHNICIAN: version() }))).toBe(true);
  expect(isOffered(product({ DOCTOR: version({ active: false }) }))).toBe(
    false,
  );
});

it('inCatalogOrder: veneers first, then by place; the ones without place go last', () => {
  const at = (
    id: string,
    category: ProductView['category'],
    position: number | null,
  ) => ({ ...product({}), id, category, position });
  const list = [
    at('sin lugar', 'CROWN', null),
    at('segunda', 'CROWN', 2),
    at('primera', 'CROWN', 1),
    at('carilla', 'VENEER', 9),
  ];
  expect(inCatalogOrder(list).map((p) => p.id)).toEqual([
    'carilla',
    'primera',
    'segunda',
    'sin lugar',
  ]);
});
