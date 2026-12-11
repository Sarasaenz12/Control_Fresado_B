/** Aviso de stock bajo: solo cuando hay mínimo definido y los disponibles quedan por debajo. Vive solo en la app. */
export function isLowStock(available: number, minStock: number | null) {
  return minStock !== null && available < minStock;
}
