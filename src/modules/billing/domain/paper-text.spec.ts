import {
  invoiceTitle,
  longDay,
  money,
  printable,
  shortDay,
} from './paper-text.js';

describe('paper texts', () => {
  it('writes pesos with dots', () => {
    expect(money(0)).toBe('$ 0');
    expect(money(95000)).toBe('$ 95.000');
    expect(money(3490500)).toBe('$ 3.490.500');
  });

  it('writes days the way the lab reads them', () => {
    expect(shortDay('2026-12-28')).toBe('28/12/2026');
    expect(longDay('2026-12-28')).toBe('Lunes 28/12/2026');
  });

  it('names the version only from the second one', () => {
    expect(invoiceTitle('D001', 1)).toBe('D001');
    expect(invoiceTitle('D001', 2)).toBe('D001 · versión 2');
  });

  it('drops what the font cannot write and keeps the accents', () => {
    expect(printable('Corona Estética ★★★ «ñ» 🦷 · 2×')).toBe(
      'Corona Estética «ñ» · 2×',
    );
    // Una tilde escrita aparte (NFD) se une a su letra.
    expect(printable('Me\u0301dica')).toBe('Médica');
  });
});
