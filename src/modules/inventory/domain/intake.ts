export interface IntakeItem {
  referenceId: string;
  quantity: number;
}

/** El mismo número de factura se escribe de muchas formas: se guarda en una sola (sin espacios sobrantes, en mayúscula). */
export function normalizeInvoiceNumber(raw: string) {
  return raw.trim().replace(/\s+/g, ' ').toUpperCase();
}

export interface ItemsProblem {
  code: 'INTAKE_EMPTY' | 'INVALID_QUANTITY' | 'DUPLICATE_REFERENCE';
  message: string;
}

/**
 * Reglas de las líneas de un ingreso: al menos una, cantidades enteras y positivas,
 * y una sola línea por referencia (si se compran 5 y 3 de la misma, es una línea de 8).
 * Devuelve el primer problema encontrado, o null si todo está bien (el dominio no lanza errores de HTTP).
 */
export function findItemsProblem(
  items: readonly IntakeItem[],
): ItemsProblem | null {
  if (items.length === 0) {
    return {
      code: 'INTAKE_EMPTY',
      message: 'El ingreso necesita al menos una referencia.',
    };
  }
  if (items.some((i) => !Number.isInteger(i.quantity) || i.quantity <= 0)) {
    return {
      code: 'INVALID_QUANTITY',
      message: 'La cantidad debe ser un número entero mayor que cero.',
    };
  }
  if (new Set(items.map((i) => i.referenceId)).size !== items.length) {
    return {
      code: 'DUPLICATE_REFERENCE',
      message: 'Una referencia solo puede aparecer una vez en el ingreso.',
    };
  }
  return null;
}
