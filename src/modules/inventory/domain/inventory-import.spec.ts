import { extractBlocks, readRow } from './inventory-import.js';

/** Hoja sintética con la forma del inventario de Camila (sin datos reales): una tabla de salidas y dos bloques de compras. */
const grid = [
  [
    'SALIDA',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    'NUEVO ST',
    null,
    null,
    null,
    'NUEVO DUO',
    null,
    null,
  ],
  [],
  [
    null,
    'TAMAÑO DISCO',
    'FECHA',
    null,
    '# DE DISCO',
    null,
    null,
    null,
    null,
    'TAMAÑO',
    '# FACTURA',
    null,
    null,
    'tamaño',
    '# factura',
  ],
  [
    1,
    '92X18A2',
    'x',
    null,
    '#165',
    null,
    null,
    null,
    1,
    '98X16WHITE',
    'MASTERDENT',
    null,
    1,
    '98X20A2',
    'MASTERDENT 53107',
  ],
  [
    2,
    '98X18A1',
    'x',
    null,
    '#166',
    null,
    null,
    null,
    2,
    '98x18 a2',
    'macrodent 74759',
    null,
    2,
    null,
    null,
  ],
  [
    3,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    3,
    null,
    null,
    null,
    3,
    '98X20A2',
    53107,
  ],
];

describe('extractBlocks', () => {
  it('finds each purchase block by its TAMAÑO / # FACTURA header and its title', () => {
    const blocks = extractBlocks(grid);
    expect(blocks.map((b) => b.title)).toEqual(['NUEVO ST', 'NUEVO DUO']);
  });

  it('ignores the usage table (its headers are not TAMAÑO / # FACTURA)', () => {
    const rows = extractBlocks(grid).flatMap((b) => b.rows);
    expect(rows.some((r) => r.sizeText === '92X18A2')).toBe(false);
  });

  it('keeps the Excel row number and the text of each non-empty row, skipping empty ones', () => {
    const [st, duo] = extractBlocks(grid);
    expect(st.rows).toEqual([
      { row: 4, sizeText: '98X16WHITE', invoiceText: 'MASTERDENT' },
      { row: 5, sizeText: '98x18 a2', invoiceText: 'macrodent 74759' },
    ]);
    expect(duo.rows.map((r) => r.row)).toEqual([4, 6]);
    expect(duo.rows[1].invoiceText).toBe('53107'); // un número suelto también se lee como texto
  });

  it('returns nothing for a sheet without purchase blocks', () => {
    expect(extractBlocks([['hola'], ['mundo']])).toEqual([]);
  });
});

describe('readRow', () => {
  it('reads size, supplier and invoice number', () => {
    expect(
      readRow({ row: 1, sizeText: '98X18A2', invoiceText: 'MASTERDENT 53107' }),
    ).toEqual({
      ok: true,
      diameter: 98,
      height: 18,
      color: 'A2',
      supplier: 'MASTERDENT',
      invoiceNumber: '53107',
    });
  });

  it('supports multi-word suppliers and lettered invoice numbers', () => {
    expect(
      readRow({
        row: 1,
        sizeText: '95x20 b1',
        invoiceText: 'Dental del Norte FE-0099',
      }),
    ).toMatchObject({
      ok: true,
      supplier: 'Dental del Norte',
      invoiceNumber: 'FE-0099',
      color: 'B1',
    });
  });

  it.each([
    ['unreadable size', '98X18A2 AIDITE', 'X 53107', 'SIZE_UNREADABLE'],
    ['empty size', '', 'MASTERDENT 1234', 'SIZE_UNREADABLE'],
    [
      'supplier without number',
      '98X18A2',
      'MASTERDENT',
      'INVOICE_NUMBER_MISSING',
    ],
    ['number without supplier', '98X18A2', '53107', 'SUPPLIER_MISSING'],
    ['no invoice at all', '98X18A2', '', 'INVOICE_MISSING'],
  ])(
    'sends %s to review instead of guessing',
    (_n, sizeText, invoiceText, reason) => {
      expect(readRow({ row: 7, sizeText, invoiceText })).toMatchObject({
        ok: false,
        reason,
      });
    },
  );
});
