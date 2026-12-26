/** El mínimo que vale para una referencia: el propio (también 0, que la deja sin aviso) o, si no tiene, el general. */
export const effectiveMinStock = (own: number | null, general: number | null) =>
  own ?? general;

/** Aviso de stock bajo: solo cuando hay mínimo definido y los disponibles quedan por debajo. Vive solo en la app. */
export function isLowStock(available: number, minStock: number | null) {
  return minStock !== null && available < minStock;
}
