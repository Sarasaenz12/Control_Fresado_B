import { FORM_COLUMNS, buildFormRow, safeCell } from './form-row.js';

const base = {
  kind: 'VERIFICATION',
  id: 'v1',
  at: new Date('2026-12-12T02:30:05Z'), // 21:30:05 del 11-dic en Bogotá
  discNumber: '#228',
  orderNumber: '00026',
  client: 'Dra. Demo',
  pieces: 2,
  workType: 'Corona Zirconio',
  area: 'CLINIC',
  brand: 'Aidite',
  color: 'VITA B3',
  teeth: '22,23',
  discType: 'HT',
  height: 18,
  reason: null,
} as const;

describe('buildFormRow', () => {
  it('fills the columns of the form in order, with the lab-day date and time', () => {
    const { cells, key } = buildFormRow(base, 'America/Bogota');
    expect(key).toBe('VERIFICATION:v1');
    expect(cells).toHaveLength(FORM_COLUMNS);
    expect(cells).toEqual([
      '11/12/2026 21:30:05', // A Marca temporal
      '11/12/2026', // B Fecha
      '#228', // C Número de Disco
      '00026', // D Número de Orden
      'Dra. Demo', // E Cliente
      '2', // F Cantidad de Unidades
      '', // G Observaciones
      'Corona Zirconio', // H Tipo de trabajo
      'Clínica', // I Ubicación
      'Aidite', // J Marca
      'VITA B3', // K Color
      '22,23', // L Dientes
      'HT', // M Tipo de disco
      '18', // N Altura
      '',
      '',
      '',
      '', // O-R: sin nombre en el formulario, vacías
    ]);
  });

  it('writes Laboratorio for LAB and leaves teeth and color empty when the order does not say them', () => {
    const { cells } = buildFormRow(
      { ...base, area: 'LAB', teeth: null, color: null },
      'UTC',
    );
    expect(cells[8]).toBe('Laboratorio');
    expect(cells[10]).toBe('');
    expect(cells[11]).toBe('');
  });

  it('marks a reprocess in the observations with its reason and keeps a distinct key', () => {
    const { cells, key } = buildFormRow(
      {
        ...base,
        kind: 'REPROCESS',
        id: 'r1',
        reason: 'Fractura en el fresado',
      },
      'UTC',
    );
    expect(key).toBe('REPROCESS:r1');
    expect(cells[6]).toBe('Reproceso: Fractura en el fresado');
  });
});

describe('safeCell', () => {
  it.each(['=1+1', '+1', '-1', '@SUM(A1)'])(
    'neutralizes the formula %j',
    (raw) => {
      expect(safeCell(raw)).toBe(`'${raw}`);
    },
  );
  it('leaves normal text alone', () => {
    expect(safeCell('Dra. Demo')).toBe('Dra. Demo');
  });
  it('a client name that looks like a formula never reaches the sheet as one', () => {
    expect(
      buildFormRow({ ...base, client: '=HYPERLINK("x")' }, 'UTC').cells[4],
    ).toBe(`'=HYPERLINK("x")`);
  });
});
