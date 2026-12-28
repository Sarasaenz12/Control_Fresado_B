import type { ProductView } from '../../products/index.js';
import { pricedItem, unpricedItem } from './catalog-item.js';

type Version = NonNullable<ProductView['versions']['DOCTOR']>;
const version = (over: Partial<Version> = {}): Version => ({
  name: 'Corona doctor',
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
  material: 'Zirconia',
  aestheticLevel: 4,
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
      material: 'Zirconia',
      aestheticLevel: 4,
      hasPhoto: true,
      name: 'Corona doctor',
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
  it('never carries a price, not even whether it is quoted', () => {
    const item = unpricedItem(product({ DOCTOR: version() }));
    expect(item).toMatchObject({ name: 'Corona doctor' });
    expect(item).not.toHaveProperty('price');
    expect(item).not.toHaveProperty('quoteOnly');
    expect(item).not.toHaveProperty('active');
  });

  it('uses the technician version when the doctor one is missing or off', () => {
    const texts = { name: 'Corona técnico' };
    expect(
      unpricedItem(product({ DENTAL_TECHNICIAN: technician })),
    ).toMatchObject(texts);
    expect(
      unpricedItem(
        product({
          DOCTOR: version({ active: false }),
          DENTAL_TECHNICIAN: technician,
        }),
      ),
    ).toMatchObject(texts);
  });

  it('hides what is offered to neither: the patient version does not count', () => {
    expect(unpricedItem(product({ PUBLIC: version() }))).toBeNull();
  });
});
