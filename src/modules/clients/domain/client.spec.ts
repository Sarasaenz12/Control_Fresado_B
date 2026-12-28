import {
  findClientProblem,
  nextClientCode,
  normalizeClient,
} from './client.js';

const doctor = {
  name: ' Dra.  Ana   Prueba ',
  type: 'DOCTOR' as const,
  rethus: '12.345-678',
  address: '  Calle 1   # 2-3 ',
  phone: ' 300  000 0000 ',
  email: ' Ana@Prueba.TEST ',
};

describe('normalizeClient', () => {
  it('cleans the spaces, keeps only the digits of the ReTHUS and lowercases the email', () => {
    expect(normalizeClient(doctor)).toEqual({
      name: 'Dra. Ana Prueba',
      type: 'DOCTOR',
      rethus: '12345678',
      address: 'Calle 1 # 2-3',
      phone: '300 000 0000',
      email: 'ana@prueba.test',
    });
  });

  it('what is not known stays null, never an empty text', () => {
    expect(
      normalizeClient({
        ...doctor,
        rethus: ' ',
        address: '',
        phone: null,
        email: '',
      }),
    ).toMatchObject({ rethus: null, address: null, phone: null, email: null });
  });
});

describe('findClientProblem', () => {
  const problem = (over: Partial<Parameters<typeof normalizeClient>[0]>) =>
    findClientProblem(normalizeClient({ ...doctor, ...over }))?.code ?? null;

  it('a doctor may have a ReTHUS or not; Camila may not know it yet', () => {
    expect([problem({}), problem({ rethus: null })]).toEqual([null, null]);
  });

  it('a ReTHUS has at least 7 digits, as in the current access page', () => {
    expect(problem({ rethus: '123456' })).toBe('CLIENT_RETHUS_INVALID');
    expect(problem({ rethus: 'no tengo' })).toBe('CLIENT_RETHUS_INVALID');
  });

  it('whoever has a ReTHUS is a doctor: a dental technician cannot carry one', () => {
    expect(problem({ type: 'DENTAL_TECHNICIAN' })).toBe(
      'CLIENT_RETHUS_NOT_ALLOWED',
    );
    expect(problem({ type: 'DENTAL_TECHNICIAN', rethus: null })).toBeNull();
  });
});

describe('nextClientCode', () => {
  it('counts each type apart', () => {
    expect(nextClientCode('DOCTOR', [])).toBe('CD001');
    expect(nextClientCode('DENTAL_TECHNICIAN', ['CD007'])).toBe('CT001');
  });

  it('follows the highest one, also past 999, without filling gaps', () => {
    expect(nextClientCode('DOCTOR', ['CD001', 'CD010', 'CT050'])).toBe('CD011');
    expect(nextClientCode('DOCTOR', ['CD999', 'CD1000'])).toBe('CD1001');
  });
});
