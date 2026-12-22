import { extractOrderNumber, isPdfComplete } from './order-document.js';

describe('extractOrderNumber', () => {
  it.each([
    ['00026.pdf', '00026'],
    ['Orden de trabajo 00026.pdf', '00026'],
    ['ticket_00035 (1).pdf', '00035'],
    ['00026-00026.pdf', '00026'], // el mismo número repetido no es ambiguo
    ['scan-2026-12-10_00041_final.pdf', '00041'],
    // Números con letra del tipo de cliente, como los nombra el sistema de pedidos.
    ['Orden D001.pdf', 'D001'],
    ['factura_t045 (2).pdf', 'T045'],
    ['D-0012.pdf', 'D012'],
    ['D001-D001.pdf', 'D001'],
  ])('%s → %s', (name, number) => {
    expect(extractOrderNumber(name)).toEqual({ number });
  });

  it.each([
    ['orden.pdf', 'NUMBER_NOT_FOUND'],
    ['26.pdf', 'NUMBER_NOT_FOUND'], // sin ceros no se acepta: podría ser cualquier cosa
    ['123456.pdf', 'NUMBER_NOT_FOUND'], // seis dígitos no es un número de orden
    ['00026 y 00027.pdf', 'NUMBER_AMBIGUOUS'],
    ['00000.pdf', 'NUMBER_NOT_FOUND'],
    ['D1.pdf', 'NUMBER_NOT_FOUND'], // con letra se exigen los 3 dígitos del sistema de pedidos
    ['Dientes D000.pdf', 'NUMBER_NOT_FOUND'],
    ['D001 y T001.pdf', 'NUMBER_AMBIGUOUS'],
    ['D001 00001.pdf', 'NUMBER_AMBIGUOUS'],
  ])('%s → %s', (name, problem) => {
    expect(extractOrderNumber(name)).toEqual({ problem });
  });
});

describe('isPdfComplete', () => {
  it('a finished PDF ends with %%EOF', () => {
    expect(
      isPdfComplete(Buffer.from('%PDF-1.7\n...contenido...\n%%EOF\n')),
    ).toBe(true);
  });
  it('a truncated one does not', () => {
    expect(isPdfComplete(Buffer.from('%PDF-1.7\n...contenido cortado'))).toBe(
      false,
    );
  });
  it('looks only at the end, not anywhere in the file', () => {
    expect(isPdfComplete(Buffer.from(`%%EOF${'x'.repeat(2000)}`))).toBe(false);
  });
});
