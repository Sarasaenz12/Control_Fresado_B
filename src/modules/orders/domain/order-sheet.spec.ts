import {
  indexSheet,
  parseDetail,
  parseOrderRow,
  parseSheetDate,
  type SheetRecord,
} from './order-sheet.js';

const TZ = 'America/Bogota';

const header = [
  'N° orden',
  'Fecha',
  'Prioridad',
  'Estado de pago',
  'Nombre del doctor / responsable',
  'Detalle de la orden',
];
const record = (over: Partial<SheetRecord> = {}): SheetRecord => ({
  'n° orden': '00026',
  fecha: '13/11/2026 16:09',
  prioridad: 'Normal',
  'estado de pago': 'Pendiente',
  'nombre del doctor / responsable': 'Dra. Demo',
  'detalle de la orden':
    '2 x Carilla Resina Fresada (T1 · Resina Fresada · dientes 11-22 · color VITA B3) — $ 360.000',
  ...over,
});

describe('parseDetail — dientes y color', () => {
  it('reads teeth and color from the technical part, whatever their order', () => {
    expect(
      parseDetail(
        '2 x Carilla (T1 · Resina Fresada · dientes 11-22 · color VITA B3) — $ 360.000\n' +
          '1 x Apoyos adicionales (T1 · dientes 23,24 · material Zirconio) — $ 90.000',
      ),
    ).toMatchObject([
      { workType: 'Carilla', pieces: 2, teeth: '11-22', color: 'VITA B3' },
      {
        workType: 'Apoyos adicionales',
        pieces: 1,
        teeth: '23,24',
        color: null,
      },
    ]);
  });
  it('leaves them null when the line does not say them (nothing is invented)', () => {
    expect(
      parseDetail('2 x Apoyos adicionales (T1 · Zirconio) — $ 90.000'),
    ).toMatchObject([
      { workType: 'Apoyos adicionales', pieces: 2, teeth: null, color: null },
    ]);
    expect(parseDetail('1 x Corona — $ 10.000')).toMatchObject([
      { workType: 'Corona', pieces: 1, teeth: null, color: null },
    ]);
  });
});

describe('parseDetail — precio que puso el script', () => {
  const charge = (line: string) => parseDetail(line)?.[0]?.charge;
  it('splits the total of the line into the price of each unit', () => {
    expect(charge('3 x Corona (T1 · dientes 11,12,13) — $ 300.000')).toEqual({
      unitPrice: 100_000,
      toQuote: false,
      units: null,
      quoted: false,
    });
  });
  it('keeps the quantity the script charged when the teeth say another one', () => {
    expect(charge('1 x Apoyos (T1 · dientes 23,24) — $ 90.000')).toMatchObject({
      unitPrice: 90_000,
      units: 1,
      quoted: false,
    });
  });
  it('reads a line still to quote', () => {
    expect(charge('1 x Abutment personalizado (T1) — a cotizar')).toEqual({
      unitPrice: null,
      toQuote: true,
      units: null,
      quoted: false,
    });
  });
  it.each(['2 x Corona — $ 100.001', '1 x Corona — $ mil'])(
    'does not guess the price of %j',
    (line) => {
      expect(charge(line)).toMatchObject({ unitPrice: null, toQuote: false });
    },
  );
});

describe('parseSheetDate', () => {
  it('reads dd/mm/yyyy hh:mm in the laboratory time zone', () => {
    expect(parseSheetDate('13/11/2026 16:09', TZ)?.toISOString()).toBe(
      '2026-11-13T21:09:00.000Z',
    );
    expect(parseSheetDate('1/2/2026 08:05', 'UTC')?.toISOString()).toBe(
      '2026-02-01T08:05:00.000Z',
    );
  });
  it.each(['', 'ayer', '31/02/2026 10:00', '13/13/2026 10:00', '2026-11-13'])(
    'rejects %j',
    (raw) => {
      expect(parseSheetDate(raw, TZ)).toBeNull();
    },
  );
});

describe('parseDetail', () => {
  it('reads one procedure per line: pieces and work type, without the price or the technical suffix', () => {
    expect(
      parseDetail(
        '1 x Corona  Zirconio NT terminada (Tintes y Glase) (T1 · Zirconio (Multi Layer - Estetico NT) ★ · color VITA A3.5) — $ 140.000\n' +
          '2 x Apoyos adicionales (T1 · Zirconio) — $ 90.000',
      ),
    ).toMatchObject([
      {
        workType: 'Corona Zirconio NT terminada (Tintes y Glase)',
        pieces: 1,
        teeth: null,
        color: 'VITA A3.5',
      },
      { workType: 'Apoyos adicionales', pieces: 2, teeth: null, color: null },
    ]);
  });
  it.each([
    '',
    '   ',
    'algo sin formato',
    '0 x Corona — $ 1',
    '1 x Corona — $ 1\nlínea rara',
  ])('is null when a line cannot be read: %j', (raw) => {
    expect(parseDetail(raw)).toBeNull();
  });
});

describe('indexSheet', () => {
  it('keys each row by its normalized header, whatever the column order', () => {
    const table = [
      [' Prioridad ', 'N° ORDEN'],
      ['Normal', '00001'],
    ];
    expect(indexSheet(table)).toEqual({
      records: [{ prioridad: 'Normal', 'n° orden': '00001' }],
      missing: expect.any(Array),
    });
  });
  it('lists the required headers that are missing', () => {
    expect(indexSheet([['N° orden']]).missing).toEqual(
      expect.arrayContaining(['fecha', 'prioridad', 'estado de pago']),
    );
    expect(indexSheet([header]).missing).toEqual([]);
  });
  it('drops fully empty rows', () => {
    expect(
      indexSheet([
        header,
        ['', '', '', '', '', ''],
        ['00001', '', '', '', '', ''],
      ]).records,
    ).toHaveLength(1);
  });
});

describe('parseOrderRow', () => {
  it('turns a row into an order draft: laboratory area, number with zeros, mapped priority and payment', () => {
    expect(
      parseOrderRow(
        record({ prioridad: '⚡ PRIME', 'estado de pago': 'Pagada' }),
        TZ,
      ),
    ).toMatchObject({
      ok: true,
      draft: {
        number: '00026',
        client: 'Dra. Demo',
        area: 'LAB',
        priority: 'PRIME',
        paymentStatus: 'PAID',
        receivedAt: new Date('2026-11-13T21:09:00.000Z'),
        procedures: [
          {
            workType: 'Carilla Resina Fresada',
            pieces: 2,
            teeth: '11-22',
            color: 'VITA B3',
          },
        ],
      },
    });
  });

  it.each([
    ['D001', 'D001'],
    ['t 45', 'T045'],
    ['N° D-12', 'D012'],
  ])(
    'reads the lettered number %j the order script assigns as %j',
    (raw, expected) => {
      const parsed = parseOrderRow(record({ 'n° orden': raw }), TZ);
      expect(parsed.ok && parsed.draft.number).toBe(expected);
    },
  );

  it.each([
    ['Pendiente', 'PENDING'],
    ['Pago parcial', 'PARTIAL'],
    ['Pagada', 'PAID'],
    ['', null],
  ])('maps the payment status %j to %j', (raw, expected) => {
    const parsed = parseOrderRow(record({ 'estado de pago': raw }), TZ);
    expect(parsed.ok && parsed.draft.paymentStatus).toBe(expected);
  });

  it.each([
    [{ 'n° orden': '' }, 'ORDER_NUMBER_MISSING'],
    [{ 'n° orden': 'JG' }, 'ORDER_NUMBER_INVALID'],
    [{ 'n° orden': 'X001' }, 'ORDER_NUMBER_INVALID'],
    [{ fecha: 'pronto' }, 'DATE_UNREADABLE'],
    [{ prioridad: 'Urgente' }, 'PRIORITY_UNKNOWN'],
    [{ 'estado de pago': 'Debe' }, 'PAYMENT_UNKNOWN'],
    [{ 'nombre del doctor / responsable': ' ' }, 'CLIENT_MISSING'],
    [{ 'detalle de la orden': 'sin formato' }, 'DETAIL_UNREADABLE'],
  ])('never invents: %j is skipped with %s', (over, reason) => {
    expect(parseOrderRow(record(over), TZ)).toEqual({ ok: false, reason });
  });
});
