import { parseSize } from './size.js';

/** Hoja leída: filas de celdas (texto, número o vacío). */
export type Grid = readonly (readonly unknown[])[];

export interface BlockRow {
  /** Número de fila en Excel (empieza en 1): así Camila encuentra el problema. */
  row: number;
  sizeText: string;
  invoiceText: string;
}

/** Una tabla de compras de la hoja («ZIRCONIO NUEVO ST», «…DUO ML», etc.). */
export interface ImportBlock {
  title: string;
  rows: BlockRow[];
}

export type ReviewReason =
  | 'SIZE_UNREADABLE'
  | 'INVOICE_MISSING'
  | 'INVOICE_NUMBER_MISSING'
  | 'SUPPLIER_MISSING';

export type ReadRowResult =
  | {
      ok: true;
      diameter: number;
      height: number;
      color: string;
      supplier: string;
      invoiceNumber: string;
    }
  | { ok: false; reason: ReviewReason };

const text = (cell: unknown) =>
  typeof cell === 'string' || typeof cell === 'number'
    ? String(cell).trim()
    : '';
const norm = (cell: unknown) =>
  text(cell).normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();

/**
 * Busca las tablas de compras: una cabecera `TAMAÑO` con `# FACTURA` justo a su derecha.
 * La tabla de salidas (`TAMAÑO DISCO`, `# DE DISCO`) no coincide: es el uso de los discos y llega con M3.
 * El título es el primer texto sobre la cabecera, junto a esas columnas.
 */
export function extractBlocks(grid: Grid): ImportBlock[] {
  const blocks: ImportBlock[] = [];
  grid.forEach((header, h) => {
    header.forEach((cell, col) => {
      if (norm(cell) !== 'TAMANO' || norm(header[col + 1]) !== '# FACTURA')
        return;
      const rows: BlockRow[] = [];
      for (let r = h + 1; r < grid.length; r++) {
        const sizeText = text(grid[r][col]);
        const invoiceText = text(grid[r][col + 1]);
        if (sizeText || invoiceText)
          rows.push({ row: r + 1, sizeText, invoiceText });
      }
      blocks.push({
        title: titleAbove(grid, h, col) ?? `Bloque ${blocks.length + 1}`,
        rows,
      });
    });
  });
  return blocks;
}

function titleAbove(grid: Grid, headerRow: number, col: number) {
  for (let r = headerRow - 1; r >= 0; r--) {
    for (const c of [col - 1, col, col + 1]) {
      const value = text(grid[r][c]);
      if (value && Number.isNaN(Number(value))) return value;
    }
  }
  return null;
}

/** «MASTERDENT 53107» → proveedor y número. El número es la última palabra si parece de factura. */
function splitInvoice(raw: string) {
  const words = raw.split(/\s+/).filter(Boolean);
  const last = words.at(-1) ?? '';
  if (/^[a-z]{0,3}-?\d{2,}$/i.test(last)) {
    return { supplier: words.slice(0, -1).join(' '), invoiceNumber: last };
  }
  return { supplier: words.join(' '), invoiceNumber: '' };
}

/**
 * Interpreta una fila. Lo que no se entiende no se adivina: devuelve el motivo para la cola de revisión.
 */
export function readRow(row: BlockRow): ReadRowResult {
  const size = parseSize(row.sizeText);
  if (!size) return { ok: false, reason: 'SIZE_UNREADABLE' };
  if (!row.invoiceText) return { ok: false, reason: 'INVOICE_MISSING' };
  const { supplier, invoiceNumber } = splitInvoice(row.invoiceText);
  if (!supplier) return { ok: false, reason: 'SUPPLIER_MISSING' };
  if (!invoiceNumber) return { ok: false, reason: 'INVOICE_NUMBER_MISSING' };
  return { ok: true, ...size, supplier, invoiceNumber };
}
