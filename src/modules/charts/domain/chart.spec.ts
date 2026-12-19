import { describe, expect, it } from 'vitest';
import { CHART_DIMENSIONS, isValidCombination } from './chart.js';

describe('gráficas guardadas: métrica y agrupación', () => {
  it('las piezas válidas se agrupan por fecha, área, material o procedimiento', () => {
    expect(CHART_DIMENSIONS.VALID_PIECES).toEqual([
      'DAY',
      'WEEK',
      'MONTH',
      'AREA',
      'MATERIAL',
      'PROCEDURE',
    ]);
    expect(isValidCombination('VALID_PIECES', 'AREA')).toBe(true);
  });

  it('los discos disponibles, por referencia o material (son de ahora, sin fecha)', () => {
    expect(isValidCombination('AVAILABLE_DISCS', 'REFERENCE')).toBe(true);
    expect(isValidCombination('AVAILABLE_DISCS', 'MONTH')).toBe(false);
    expect(isValidCombination('VALID_PIECES', 'REFERENCE')).toBe(false);
  });
});
