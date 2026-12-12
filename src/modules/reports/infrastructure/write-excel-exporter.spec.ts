import readXlsxFile from 'read-excel-file/node';
import { WriteExcelExporter } from './write-excel-exporter.js';

describe('WriteExcelExporter', () => {
  it('writes every sheet with its header and rows, numbers as numbers, blanks empty', async () => {
    const bytes = await new WriteExcelExporter().build([
      {
        name: 'Resumen',
        headers: ['Desde', 'Piezas'],
        rows: [['2026-12-01', 9]],
      },
      {
        name: 'Detalle',
        headers: ['Disco', 'Días'],
        rows: [
          ['', 0],
          ['#228', 4],
        ],
      },
    ]);
    // Un .xlsx es un zip: empieza con «PK».
    expect(bytes.subarray(0, 2).toString()).toBe('PK');
    const sheets = await readXlsxFile(bytes);
    expect(sheets.map((s) => s.sheet)).toEqual(['Resumen', 'Detalle']);
    expect(sheets[0].data).toEqual([
      ['Desde', 'Piezas'],
      ['2026-12-01', 9],
    ]);
    expect(sheets[1].data).toEqual([
      ['Disco', 'Días'],
      [null, 0],
      ['#228', 4],
    ]);
  });

  it('keeps accents, the multiplication sign and text that looks like a formula as plain text', async () => {
    const bytes = await new WriteExcelExporter().build([
      {
        name: 'Existencias',
        headers: ['Referencia'],
        rows: [['98×18 A2'], ['=1+1'], ['Clínica']],
      },
    ]);
    const [{ data }] = await readXlsxFile(bytes);
    expect(data.slice(1)).toEqual([['98×18 A2'], ['=1+1'], ['Clínica']]);
  });

  it('writes a sheet with headers only when there is no data', async () => {
    const bytes = await new WriteExcelExporter().build([
      { name: 'Vacía', headers: ['A', 'B'], rows: [] },
    ]);
    const [{ data }] = await readXlsxFile(bytes);
    expect(data).toEqual([['A', 'B']]);
  });
});
