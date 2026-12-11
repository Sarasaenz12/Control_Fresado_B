import type { OrderPriority } from './order.js';

/** Días hábiles de entrega por prioridad: Normal 3, Prime 1 (el recargo de Prime está fuera de V1). */
const BUSINESS_DAYS: Record<OrderPriority, number> = { NORMAL: 3, PRIME: 1 };

const DAY_MS = 24 * 60 * 60 * 1000;

/** Día (`AAAA-MM-DD`) en que cae un instante en la zona horaria del laboratorio. */
export function localDay(instant: Date, timeZone: string): string {
  // `en-CA` formatea como AAAA-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant);
}

const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Lunes a viernes. Es el calendario por defecto; los festivos se podrán sumar con otro calendario. */
export function isWeekday(day: string): boolean {
  const weekday = new Date(toTime(day)).getUTCDay();
  return weekday !== 0 && weekday !== 6;
}

/**
 * Suma días hábiles a un día (`AAAA-MM-DD`). Se avanza de día en día contando solo los hábiles, así que desde un
 * sábado o domingo «+1» es el lunes. `isBusinessDay` es el calendario configurable (por defecto lunes a viernes).
 */
export function addBusinessDays(
  day: string,
  count: number,
  isBusinessDay: (day: string) => boolean = isWeekday,
): string {
  let current = toTime(day);
  let remaining = count;
  while (remaining > 0) {
    current += DAY_MS;
    if (isBusinessDay(toDay(current))) remaining -= 1;
  }
  return toDay(current);
}

/** Fecha comprometida de una orden: días hábiles según la prioridad, contados desde el día de recepción. */
export function dueDay(
  priority: OrderPriority,
  receivedAt: Date,
  timeZone: string,
): string {
  return addBusinessDays(
    localDay(receivedAt, timeZone),
    BUSINESS_DAYS[priority],
  );
}
