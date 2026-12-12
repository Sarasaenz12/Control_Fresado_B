import type { Consolidated } from './consolidated.js';
import type {
  InUseItem,
  MovementItem,
  MovementType,
  SupplierPurchases,
  UsageTimes,
} from './inventory-reports.js';

/** Una hoja del Excel: encabezados y filas. Solo texto y números; nada de datos de pacientes. */
export interface ExportSheet {
  /** Hasta 31 caracteres y sin `[ ] : * ? / \` (límites de Excel). */
  name: string;
  headers: string[];
  rows: (string | number)[][];
}

const AREAS: Record<string, string> = { LAB: 'Laboratorio', CLINIC: 'Clínica' };
const MOVEMENTS: Record<MovementType, string> = {
  INTAKE: 'Ingreso',
  DELIVERY: 'Entrega',
  RETURN: 'Devolución',
};
const OUTCOMES = { EXHAUSTED: 'Agotado', REUSABLE: 'Reutilizable' } as const;

/** Una celda vacía en la pantalla (sin número de disco) queda vacía en el Excel. */
const text = (value: string | null) => value ?? '';

// --- Consolidado ---------------------------------------------------------------------------------------------------

/** Las mismas cifras del consolidado en pantalla: un resumen y una hoja por agrupación. */
export function consolidatedSheets(c: Consolidated): ExportSheet[] {
  const group = (
    name: string,
    label: string,
    counts: Consolidated['byDay'],
    translate = false,
  ): ExportSheet => ({
    name,
    headers: [label, 'Piezas'],
    rows: counts.map((n) => [
      translate ? (AREAS[n.key] ?? n.key) : n.key,
      n.pieces,
    ]),
  });
  return [
    {
      name: 'Resumen',
      headers: ['Desde', 'Hasta', 'Piezas fresadas válidas'],
      rows: [[c.from, c.to, c.total]],
    },
    group('Por día', 'Día', c.byDay),
    group('Por mes', 'Mes', c.byMonth),
    group('Por área', 'Área', c.byArea, true),
    group('Por material', 'Material', c.byMaterial),
    group('Por procedimiento', 'Procedimiento', c.byProcedure),
  ];
}

// --- Inventario y discos -------------------------------------------------------------------------------------------

export interface StockExportLine {
  name: string;
  material: string;
  brand: string;
  discType: string;
  available: number;
  inUse: number;
  retired: number;
  minStock: number | null;
  lowStock: boolean;
}

export function stockSheets(report: {
  totals: { available: number; inUse: number; retired: number };
  items: StockExportLine[];
}): ExportSheet[] {
  const rows = report.items.map((i) => [
    i.material,
    i.brand,
    i.discType,
    i.name,
    i.available,
    i.inUse,
    i.retired,
    i.minStock ?? '',
    i.lowStock ? 'Sí' : 'No',
  ]);
  rows.push([
    'Total',
    '',
    '',
    '',
    report.totals.available,
    report.totals.inUse,
    report.totals.retired,
    '',
    '',
  ]);
  return [
    {
      name: 'Existencias',
      headers: [
        'Material',
        'Marca',
        'Tipo',
        'Referencia',
        'Disponibles',
        'En uso',
        'Retirados',
        'Mínimo',
        'Stock bajo',
      ],
      rows,
    },
  ];
}

export function inUseSheets(report: { items: InUseItem[] }): ExportSheet[] {
  return [
    {
      name: 'Discos en uso',
      headers: [
        'Disco',
        'Material',
        'Referencia',
        'Lo tiene',
        'Desde',
        'Días en uso',
      ],
      rows: report.items.map((i) => [
        text(i.discNumber),
        i.material,
        i.reference,
        i.recipient,
        i.since,
        i.days,
      ]),
    },
  ];
}

export function movementsSheets(report: {
  items: MovementItem[];
}): ExportSheet[] {
  return [
    {
      name: 'Movimientos',
      headers: [
        'Fecha',
        'Movimiento',
        'Disco',
        'Material',
        'Referencia',
        'Cantidad',
        'Detalle',
      ],
      rows: report.items.map((i) => [
        i.date,
        MOVEMENTS[i.type],
        text(i.discNumber),
        i.material,
        i.reference,
        i.quantity,
        i.detail,
      ]),
    },
  ];
}

export function usageTimesSheets(report: UsageTimes): ExportSheet[] {
  return [
    {
      name: 'Usos terminados',
      headers: [
        'Disco',
        'Material',
        'Referencia',
        'Lo tuvo',
        'Entrega',
        'Devolución',
        'Días de uso',
        'Resultado',
      ],
      rows: report.items.map((i) => [
        text(i.discNumber),
        i.material,
        i.reference,
        i.recipient,
        i.startedOn,
        i.endedOn,
        i.days,
        OUTCOMES[i.outcome],
      ]),
    },
    {
      name: 'Promedios',
      headers: ['Material', 'Usos', 'Promedio de días'],
      rows: [
        ['Todos', report.uses, report.averageDays],
        ...report.byMaterial.map((m) => [m.material, m.uses, m.averageDays]),
      ],
    },
  ];
}

export function purchasesSheets(report: {
  suppliers: SupplierPurchases[];
}): ExportSheet[] {
  return [
    {
      name: 'Proveedores',
      headers: ['Proveedor', 'Facturas', 'Discos'],
      rows: report.suppliers.map((s) => [s.supplier, s.invoices, s.discs]),
    },
    {
      name: 'Detalle',
      headers: ['Proveedor', 'Material', 'Referencia', 'Cantidad'],
      rows: report.suppliers.flatMap((s) =>
        s.lines.map((l) => [s.supplier, l.material, l.reference, l.quantity]),
      ),
    },
  ];
}
