import { safeFileName } from './file-type.js';

describe('safeFileName', () => {
  it('repairs a UTF-8 name that arrived as latin1, and leaves a good one alone', () => {
    const garbled = Buffer.from('Peña.pdf', 'utf8').toString('latin1');
    expect(safeFileName(garbled)).toBe('Peña.pdf');
    expect(safeFileName('Peña.pdf')).toBe('Peña.pdf');
    expect(safeFileName('Orden — 1.pdf')).toBe('Orden — 1.pdf');
  });
  it('drops folders and falls back when nothing is left', () => {
    expect(safeFileName('C:\\tmp\\a.stl')).toBe('a.stl');
    expect(safeFileName('  ', 'archivo')).toBe('archivo');
  });
});
