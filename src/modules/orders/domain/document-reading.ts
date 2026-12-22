import type { DocumentKind } from './order-document.js';
import { normalizeOrderNumber } from './order-number.js';

/** Un ítem tal como lo dice el PDF. `toQuote` solo puede ser verdadero en un ticket que diga «A COTIZAR». */
export interface ReadItem {
  name: string;
  detail: string | null;
  quantity: number;
  toQuote: boolean;
}

/** Lo que se pudo leer de un PDF. Es una **propuesta para revisar**: nunca autoriza ni quita nada por sí sola. */
export interface DocumentReading {
  documentType: DocumentKind;
  number: string;
  items: ReadItem[];
}

const SEPARATOR = /^(-\s*){5,}$/;
// El número puede llevar la letra del tipo de cliente (`D001`, `T045`); lo valida normalizeOrderNumber.
const HEADER =
  /^(ORDEN DE TRABAJO|FACTURA)\s+N[°º]?\s*([DT]?[\s-]*\d{1,6})\s*$/i;
const WORK_ORDER_QUANTITY = /^Cantidad:\s*(\d+)\b/i;
const TICKET_LINE = /^(\d+)\s*x\s*(A\s+COTIZAR|\$.*)$/i;
const SECTION_START = {
  WORK_ORDER: /^TRABAJOS$/i,
  PRICE_TICKET: /^DETALLE$/i,
} as const;

function splitNameAndDetail(text: string): Pick<ReadItem, 'name' | 'detail'> {
  const [name, ...rest] = text.split(' — ');
  const detail = rest
    .join(' — ')
    .replace(/\s*·\s*$/, '')
    .trim();
  return { name: name.trim(), detail: detail || null };
}

/**
 * Lee el texto de la orden de trabajo o del ticket de precios (el que genera el sistema de pedidos).
 * Tolerante pero sin inventar: si falta el encabezado, el número, la sección de ítems o un ítem no cierra,
 * devuelve null y el PDF queda para revisión humana.
 */
export function readDocumentText(text: string): DocumentReading | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const header = lines.map((l) => HEADER.exec(l)).find(Boolean);
  if (!header) return null;
  const number = normalizeOrderNumber(header[2]);
  if (number === null) return null;
  const documentType: DocumentKind =
    header[1].toUpperCase() === 'FACTURA' ? 'PRICE_TICKET' : 'WORK_ORDER';

  const start = lines.findIndex((l) => SECTION_START[documentType].test(l));
  if (start === -1) return null;

  const items: ReadItem[] = [];
  let description: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (SEPARATOR.test(line)) break;
    const closing =
      documentType === 'WORK_ORDER'
        ? WORK_ORDER_QUANTITY.exec(line)
        : TICKET_LINE.exec(line);
    if (!closing) {
      description.push(line);
      continue;
    }
    const quantity = Number(closing[1]);
    if (description.length === 0 || quantity < 1) return null;
    const toQuote =
      documentType === 'PRICE_TICKET' && /^A\s+COTIZAR$/i.test(closing[2]);
    items.push({
      ...splitNameAndDetail(description.join(' ')),
      quantity,
      toQuote,
    });
    description = [];
  }
  // Un ítem que no cierra (sin cantidad) o ninguno leído: no se completa a la fuerza.
  return description.length > 0 || items.length === 0
    ? null
    : { documentType, number, items };
}
