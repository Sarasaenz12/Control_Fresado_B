export type ReportArea = 'LAB' | 'CLINIC';

/** Piezas fresadas válidas de una verificación vigente, ya con su día local, material, procedimiento y área. */
export interface ValidPiece {
  /** Día local del laboratorio, `AAAA-MM-DD`. */
  day: string;
  material: string;
  /** El tipo de trabajo («Corona Zirconio»): es la agrupación «por procedimiento». */
  procedure: string;
  /** Área del cliente de la orden (así cuentan los reportes). */
  area: ReportArea;
  pieces: number;
}

export interface Count {
  key: string;
  pieces: number;
}

export interface Consolidated {
  from: string;
  to: string;
  total: number;
  /** Cada día del rango, con ceros donde no hubo fresado. */
  byDay: Count[];
  /** Cada mes que toca el rango. */
  byMonth: Count[];
  /** Siempre las dos áreas. */
  byArea: Count[];
  /** Solo los que aparecen: más piezas primero y, a igualdad, por nombre. */
  byMaterial: Count[];
  byProcedure: Count[];
}

/** Los días `AAAA-MM-DD` de `from` a `to`, ambos incluidos. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (cursor <= end) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

const add = (counts: Map<string, number>, key: string, pieces: number) =>
  counts.set(key, (counts.get(key) ?? 0) + pieces);

const ranked = (counts: Map<string, number>): Count[] =>
  [...counts]
    .map(([key, pieces]) => ({ key, pieces }))
    .sort((a, b) => b.pieces - a.pieces || a.key.localeCompare(b.key));

const inOrder = (keys: string[], counts: Map<string, number>): Count[] =>
  keys.map((key) => ({ key, pieces: counts.get(key) ?? 0 }));

/**
 * Consolidado de piezas fresadas válidas (RF-033): **un solo conteo** con varias agrupaciones, así todas suman el mismo
 * total. La unidad es la pieza; los reprocesos y lo revertido no entran (el origen solo entrega lo vigente).
 * Lo que cae fuera de `from`–`to` se ignora.
 */
export function buildConsolidated(
  rows: ValidPiece[],
  from: string,
  to: string,
): Consolidated {
  const days = daysBetween(from, to);
  const byDay = new Map<string, number>();
  const byMonth = new Map<string, number>();
  const byArea = new Map<string, number>();
  const byMaterial = new Map<string, number>();
  const byProcedure = new Map<string, number>();
  let total = 0;

  for (const row of rows) {
    if (row.day < from || row.day > to) continue;
    total += row.pieces;
    add(byDay, row.day, row.pieces);
    add(byMonth, row.day.slice(0, 7), row.pieces);
    add(byArea, row.area, row.pieces);
    add(byMaterial, row.material, row.pieces);
    add(byProcedure, row.procedure, row.pieces);
  }

  return {
    from,
    to,
    total,
    byDay: inOrder(days, byDay),
    byMonth: inOrder([...new Set(days.map((d) => d.slice(0, 7)))], byMonth),
    byArea: inOrder(['LAB', 'CLINIC'], byArea),
    byMaterial: ranked(byMaterial),
    byProcedure: ranked(byProcedure),
  };
}
