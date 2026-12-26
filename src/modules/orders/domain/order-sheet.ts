import { autoUnits } from './order-price.js';
import { normalizeOrderNumber } from './order-number.js';
import type { Charge, OrderPriority, PaymentStatus } from './order.js';

/** Una fila del Sheet de órdenes, con los encabezados normalizados como llaves. */
export type SheetRecord = Record<string, string>;

/** Orden leída del Sheet, lista para crearse. Las que llegan por el Sheet son siempre de laboratorio. */
export interface OrderDraft {
  number: string;
  client: string;
  area: 'LAB';
  priority: OrderPriority;
  paymentStatus: PaymentStatus | null;
  receivedAt: Date;
  procedures: SheetProcedure[];
}

export type SkipReason =
  | 'ORDER_NUMBER_MISSING'
  | 'ORDER_NUMBER_INVALID'
  | 'DATE_UNREADABLE'
  | 'PRIORITY_UNKNOWN'
  | 'PAYMENT_UNKNOWN'
  | 'CLIENT_MISSING'
  | 'DETAIL_UNREADABLE';

export type ParsedRow =
  { ok: true; draft: OrderDraft } | { ok: false; reason: SkipReason };

/** Encabezados sin los que no se puede leer la pestaña «Órdenes» (ya normalizados). */
const REQUIRED_HEADERS = [
  'n° orden',
  'fecha',
  'prioridad',
  'estado de pago',
  'nombre del doctor / responsable',
  'detalle de la orden',
];

/** Minúsculas, sin acentos ni espacios de más: `« Prioridad »` y `PRIORIDAD` son el mismo encabezado. */
const normalizeHeader = (raw: string) =>
  raw
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();

/**
 * Convierte la tabla del Sheet (primera fila = encabezados) en registros por nombre de columna: así el orden de las
 * columnas no importa. Devuelve también los encabezados obligatorios que faltan. Descarta filas totalmente vacías.
 * Si un encabezado se repite gana la primera columna.
 */
export function indexSheet(table: string[][]): {
  records: SheetRecord[];
  missing: string[];
} {
  const [headerRow = [], ...rows] = table;
  const keys = headerRow.map(normalizeHeader);
  const records = rows
    .filter((row) => row.some((cell) => cell.trim() !== ''))
    .map((row) => {
      const record: SheetRecord = {};
      keys.forEach((key, i) => {
        if (key !== '' && !(key in record)) record[key] = (row[i] ?? '').trim();
      });
      return record;
    });
  return {
    records,
    missing: REQUIRED_HEADERS.filter((h) => !keys.includes(h)),
  };
}

/** Diferencia (ms) entre la hora de pared de la zona y UTC en un instante dado. */
function zoneOffset(instant: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(instant)
      .map((p) => [p.type, Number(p.value)]),
  );
  const wall = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return wall - Math.floor(instant / 1000) * 1000;
}

/** `dd/mm/aaaa hh:mm` (hora del laboratorio) a instante UTC; null si no es una fecha real. */
export function parseSheetDate(raw: string, timeZone: string): Date | null {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(
    raw.trim(),
  );
  if (!match) return null;
  const [day, month, year, hour, minute] = match.slice(1).map(Number);
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wall);
  // Date.UTC desborda (31/02 → marzo): si el día no coincide, la fecha no existía.
  if (
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59
  ) {
    return null;
  }
  return new Date(wall - zoneOffset(wall, timeZone));
}

/** Un procedimiento leído del Sheet. Dientes y color son opcionales: solo si la línea los dice. */
export interface SheetProcedure {
  workType: string;
  pieces: number;
  teeth: string | null;
  color: string | null;
  /** El precio que ya puso el script: es el que se le cobró al cliente. */
  charge: Charge;
}

const TEETH = /·\s*dientes\s+([^·)]+?)\s*(?=·|\)|$)/i;
const COLOR = /·\s*color\s+([^·)]+?)\s*(?=·|\)|$)/i;

/** Dientes y color del resto técnico `(T1 · … · dientes 11-22 · color VITA B3)`, en cualquier orden. */
function readTechnical(
  suffix: string,
): Pick<SheetProcedure, 'teeth' | 'color'> {
  const clean = (m: RegExpExecArray | null) =>
    m ? m[1].replace(/\s+/g, ' ').trim() || null : null;
  return { teeth: clean(TEETH.exec(suffix)), color: clean(COLOR.exec(suffix)) };
}

const DETAIL_LINE = /^(\d+)\s*x\s+(.+?)\s+—\s+(?:\$\s*(.*)|a cotizar)$/i;
/** Resto técnico entre paréntesis que el Sheet añade tras el nombre: `(T1 · material · dientes …)`. */
const TECHNICAL_SUFFIX = /\s*\(T\d+\s*·.*$/;

/**
 * Precio por unidad a partir del total de la línea. Si el total no se entiende o no se reparte exacto entre la cantidad,
 * queda sin precio: no se redondea lo que se le cobró al cliente.
 */
function readUnitPrice(rawTotal: string, quantity: number): number | null {
  if (!/^\d{1,3}(\.\d{3})*$/.test(rawTotal.trim())) return null;
  const unitPrice = Number(rawTotal.replaceAll('.', '')) / quantity;
  return Number.isInteger(unitPrice) ? unitPrice : null;
}

/**
 * Lee «Detalle de la orden»: una línea por procedimiento (`2 x Carilla … — $ total`, o `— a cotizar`). Si **cualquier** línea no se entiende devuelve null: no se adivina nada.
 */
export function parseDetail(raw: string): SheetProcedure[] | null {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l !== '');
  if (lines.length === 0) return null;
  const procedures: SheetProcedure[] = [];
  for (const line of lines) {
    const match = DETAIL_LINE.exec(line);
    if (!match) return null;
    const pieces = Number(match[1]);
    const technical = readTechnical(TECHNICAL_SUFFIX.exec(match[2])?.[0] ?? '');
    const workType = match[2]
      .replace(TECHNICAL_SUFFIX, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (pieces < 1 || workType === '') return null;
    const total: string | undefined = match[3];
    procedures.push({
      workType,
      pieces,
      ...technical,
      charge: {
        unitPrice: total === undefined ? null : readUnitPrice(total, pieces),
        toQuote: total === undefined,
        quoted: false,
        // La cantidad de la línea es la que cobró el script, aunque no coincida con los dientes.
        units:
          autoUnits({ pieces, teeth: technical.teeth }) === pieces
            ? null
            : pieces,
      },
    });
  }
  return procedures;
}

function priorityOf(raw: string): OrderPriority | null {
  const text = normalizeHeader(raw);
  if (text === 'normal') return 'NORMAL';
  return text.includes('prime') ? 'PRIME' : null;
}

const PAYMENT_BY_TEXT: Record<string, PaymentStatus> = {
  pendiente: 'PENDING',
  'pago parcial': 'PARTIAL',
  pagada: 'PAID',
};

/**
 * Una fila del Sheet a una orden lista para crearse, o el motivo por el que se salta. **Nunca completa lo que
 * falta ni adivina lo que no entiende**: la fila saltada queda para revisión.
 */
export function parseOrderRow(
  record: SheetRecord,
  timeZone: string,
): ParsedRow {
  const rawNumber = record['n° orden'] ?? '';
  if (rawNumber.trim() === '')
    return { ok: false, reason: 'ORDER_NUMBER_MISSING' };
  const number = normalizeOrderNumber(rawNumber);
  if (number === null) return { ok: false, reason: 'ORDER_NUMBER_INVALID' };

  const receivedAt = parseSheetDate(record.fecha ?? '', timeZone);
  if (receivedAt === null) return { ok: false, reason: 'DATE_UNREADABLE' };

  const priority = priorityOf(record.prioridad ?? '');
  if (priority === null) return { ok: false, reason: 'PRIORITY_UNKNOWN' };

  const rawPayment = normalizeHeader(record['estado de pago'] ?? '');
  const paymentStatus =
    rawPayment === '' ? null : (PAYMENT_BY_TEXT[rawPayment] ?? undefined);
  if (paymentStatus === undefined)
    return { ok: false, reason: 'PAYMENT_UNKNOWN' };

  const client = (record['nombre del doctor / responsable'] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (client === '') return { ok: false, reason: 'CLIENT_MISSING' };

  const procedures = parseDetail(record['detalle de la orden'] ?? '');
  if (procedures === null) return { ok: false, reason: 'DETAIL_UNREADABLE' };

  return {
    ok: true,
    draft: {
      number,
      client,
      area: 'LAB',
      priority,
      paymentStatus,
      receivedAt,
      procedures,
    },
  };
}
