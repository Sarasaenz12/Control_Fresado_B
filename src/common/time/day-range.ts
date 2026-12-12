/** ¿Es `AAAA-MM-DD` un día real del calendario? */
export function isValidDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(`${day}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day
  );
}

/** Diferencia (ms) entre la hora de pared de la zona y UTC en ese instante (Bogotá: −5 h). */
function offsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)!.value);
  const wall = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return wall - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Instante UTC en que empieza el día local (`AAAA-MM-DD`) en esa zona. */
function startOfLocalDay(day: string, timeZone: string): Date {
  const guess = new Date(`${day}T00:00:00Z`);
  const first = new Date(guess.getTime() - offsetMs(guess, timeZone));
  // Se vuelve a medir en el instante hallado: corrige los días en que cambia la hora.
  return new Date(guess.getTime() - offsetMs(first, timeZone));
}

/**
 * Rango [from, to) de un día local del laboratorio. Los cambios de producción se guardan en UTC, pero «el día de
 * Camila» es el de su zona horaria: uno hecho a las 21:30 en Bogotá es de ese día aunque en UTC ya sea el siguiente.
 */
export function dayRange(
  day: string,
  timeZone: string,
): { from: Date; to: Date } {
  const next = new Date(`${day}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return {
    from: startOfLocalDay(day, timeZone),
    to: startOfLocalDay(next.toISOString().slice(0, 10), timeZone),
  };
}

/** El día local (`AAAA-MM-DD`) en que cae un instante en la zona del laboratorio. */
export function localDay(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}
