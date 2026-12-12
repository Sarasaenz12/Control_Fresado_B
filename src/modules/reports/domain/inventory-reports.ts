import { daysBetween } from './consolidated.js';

/** Lo que los reportes saben de una referencia. */
export interface ReferenceInfo {
  id: string;
  /** Medida corta: `98×18 A2`. */
  name: string;
  materialId: string;
  material: string;
}

/** Un periodo de uso de un disco, con los días ya en la zona del laboratorio (`AAAA-MM-DD`). */
export interface UseInput {
  discNumber: string | null;
  referenceId: string;
  recipient: string;
  startedOn: string;
  /** Nulo mientras el disco sigue en uso. */
  endedOn: string | null;
  outcome: 'EXHAUSTED' | 'REUSABLE' | null;
}

/** Un ingreso (compra) con el día de la factura. */
export interface PurchaseInput {
  date: string;
  supplier: string;
  invoiceNumber: string;
  items: { referenceId: string; quantity: number }[];
}

export interface ReportFilter {
  /** Días del laboratorio, ambos incluidos. */
  from?: string;
  to?: string;
  materialId?: string;
  referenceId?: string;
}

const matchesReference = (ref: ReferenceInfo | undefined, f: ReportFilter) =>
  ref !== undefined &&
  (f.materialId === undefined || ref.materialId === f.materialId) &&
  (f.referenceId === undefined || ref.id === f.referenceId);

const inRange = (day: string, f: ReportFilter) =>
  (f.from === undefined || day >= f.from) &&
  (f.to === undefined || day <= f.to);

/** Días de uso: de la entrega al fin (o a hoy). Entregado y devuelto el mismo día = 0. */
export function daysOfUse(start: string, end: string): number {
  return Math.max(0, daysBetween(start, end).length - 1);
}

const average = (values: number[]) =>
  values.length === 0
    ? 0
    : Math.round((values.reduce((t, v) => t + v, 0) / values.length) * 10) / 10;

const byText = (a: string, b: string) => a.localeCompare(b);

// --- Discos en uso -----------------------------------------------------------------------------------------------

export interface InUseItem {
  discNumber: string | null;
  reference: string;
  material: string;
  recipient: string;
  since: string;
  days: number;
}

/** Discos que están ahora en producción, los de más días primero. */
export function inUseReport(
  uses: UseInput[],
  refs: Map<string, ReferenceInfo>,
  today: string,
  filter: ReportFilter,
): { total: number; items: InUseItem[] } {
  const items = uses
    .filter(
      (u) =>
        u.endedOn === null && matchesReference(refs.get(u.referenceId), filter),
    )
    .map((u): InUseItem => {
      const ref = refs.get(u.referenceId)!;
      return {
        discNumber: u.discNumber,
        reference: ref.name,
        material: ref.material,
        recipient: u.recipient,
        since: u.startedOn,
        days: daysOfUse(u.startedOn, today),
      };
    })
    .sort(
      (a, b) =>
        b.days - a.days || byText(a.discNumber ?? '', b.discNumber ?? ''),
    );
  return { total: items.length, items };
}

// --- Tiempos de uso ----------------------------------------------------------------------------------------------

export interface UsageItem {
  discNumber: string | null;
  reference: string;
  material: string;
  recipient: string;
  startedOn: string;
  endedOn: string;
  days: number;
  outcome: 'EXHAUSTED' | 'REUSABLE';
}

export interface UsageTimes {
  uses: number;
  averageDays: number;
  byMaterial: { material: string; uses: number; averageDays: number }[];
  items: UsageItem[];
}

/** Periodos de uso **terminados** entre dos días (por el día en que se devolvieron), con su duración. */
export function usageTimesReport(
  uses: UseInput[],
  refs: Map<string, ReferenceInfo>,
  filter: ReportFilter,
): UsageTimes {
  const items = uses
    .filter(
      (
        u,
      ): u is UseInput & {
        endedOn: string;
        outcome: 'EXHAUSTED' | 'REUSABLE';
      } =>
        u.endedOn !== null &&
        u.outcome !== null &&
        inRange(u.endedOn, filter) &&
        matchesReference(refs.get(u.referenceId), filter),
    )
    .map((u): UsageItem => {
      const ref = refs.get(u.referenceId)!;
      return {
        discNumber: u.discNumber,
        reference: ref.name,
        material: ref.material,
        recipient: u.recipient,
        startedOn: u.startedOn,
        endedOn: u.endedOn,
        days: daysOfUse(u.startedOn, u.endedOn),
        outcome: u.outcome,
      };
    })
    .sort(
      (a, b) =>
        a.endedOn.localeCompare(b.endedOn) ||
        byText(a.discNumber ?? '', b.discNumber ?? ''),
    );

  const materials = [...new Set(items.map((i) => i.material))].sort(byText);
  return {
    uses: items.length,
    averageDays: average(items.map((i) => i.days)),
    byMaterial: materials.map((material) => {
      const mine = items.filter((i) => i.material === material);
      return {
        material,
        uses: mine.length,
        averageDays: average(mine.map((i) => i.days)),
      };
    }),
    items,
  };
}

// --- Movimientos -------------------------------------------------------------------------------------------------

export type MovementType = 'INTAKE' | 'DELIVERY' | 'RETURN';

export interface MovementItem {
  date: string;
  type: MovementType;
  /** Nulo en un ingreso (los discos aún no tienen número) o mientras Camila no lo asigna. */
  discNumber: string | null;
  reference: string;
  material: string;
  /** Discos que mueve: la cantidad del ingreso, 1 en una entrega o devolución. */
  quantity: number;
  /** Ingreso: proveedor y factura · entrega: quién recibe · devolución: resultado. */
  detail: string;
}

const MOVEMENT_ORDER: Record<MovementType, number> = {
  INTAKE: 0,
  DELIVERY: 1,
  RETURN: 2,
};
const OUTCOME_TEXT = {
  EXHAUSTED: 'Agotado',
  REUSABLE: 'Reutilizable',
} as const;

/** Ingresos, entregas y devoluciones de discos entre dos días, en orden cronológico. */
export function movementsReport(
  purchases: PurchaseInput[],
  uses: UseInput[],
  refs: Map<string, ReferenceInfo>,
  filter: ReportFilter,
): {
  total: number;
  byType: Record<MovementType, number>;
  items: MovementItem[];
} {
  const items: MovementItem[] = [];
  const push = (
    item: Omit<MovementItem, 'reference' | 'material'>,
    referenceId: string,
  ) => {
    const ref = refs.get(referenceId);
    if (matchesReference(ref, filter) && inRange(item.date, filter)) {
      items.push({ ...item, reference: ref!.name, material: ref!.material });
    }
  };
  for (const p of purchases) {
    for (const i of p.items) {
      push(
        {
          date: p.date,
          type: 'INTAKE',
          discNumber: null,
          quantity: i.quantity,
          detail: `${p.supplier} · ${p.invoiceNumber}`,
        },
        i.referenceId,
      );
    }
  }
  for (const u of uses) {
    push(
      {
        date: u.startedOn,
        type: 'DELIVERY',
        discNumber: u.discNumber,
        quantity: 1,
        detail: u.recipient,
      },
      u.referenceId,
    );
    if (u.endedOn !== null && u.outcome !== null) {
      push(
        {
          date: u.endedOn,
          type: 'RETURN',
          discNumber: u.discNumber,
          quantity: 1,
          detail: OUTCOME_TEXT[u.outcome],
        },
        u.referenceId,
      );
    }
  }
  items.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      MOVEMENT_ORDER[a.type] - MOVEMENT_ORDER[b.type] ||
      byText(a.discNumber ?? '', b.discNumber ?? ''),
  );
  const byType: Record<MovementType, number> = {
    INTAKE: 0,
    DELIVERY: 0,
    RETURN: 0,
  };
  for (const i of items) byType[i.type] += i.quantity;
  return { total: items.length, byType, items };
}

// --- Compras por proveedor ---------------------------------------------------------------------------------------

export interface SupplierPurchases {
  supplier: string;
  invoices: number;
  discs: number;
  lines: { reference: string; material: string; quantity: number }[];
}

/** Lo comprado a cada proveedor entre dos días, de más a menos discos. Solo cuenta lo que pasa el filtro. */
export function purchasesReport(
  purchases: PurchaseInput[],
  refs: Map<string, ReferenceInfo>,
  filter: ReportFilter,
): { invoices: number; discs: number; suppliers: SupplierPurchases[] } {
  const suppliers = new Map<
    string,
    { invoices: number; lines: Map<string, number> }
  >();
  for (const p of purchases) {
    if (!inRange(p.date, filter)) continue;
    const mine = p.items.filter((i) =>
      matchesReference(refs.get(i.referenceId), filter),
    );
    if (mine.length === 0) continue;
    const entry = suppliers.get(p.supplier) ?? {
      invoices: 0,
      lines: new Map(),
    };
    entry.invoices += 1;
    for (const i of mine)
      entry.lines.set(
        i.referenceId,
        (entry.lines.get(i.referenceId) ?? 0) + i.quantity,
      );
    suppliers.set(p.supplier, entry);
  }
  const result = [...suppliers].map(([supplier, entry]): SupplierPurchases => {
    const lines = [...entry.lines]
      .map(([referenceId, quantity]) => ({
        reference: refs.get(referenceId)!.name,
        material: refs.get(referenceId)!.material,
        quantity,
      }))
      .sort(
        (a, b) => b.quantity - a.quantity || byText(a.reference, b.reference),
      );
    return {
      supplier,
      invoices: entry.invoices,
      discs: lines.reduce((t, l) => t + l.quantity, 0),
      lines,
    };
  });
  result.sort((a, b) => b.discs - a.discs || byText(a.supplier, b.supplier));
  return {
    invoices: result.reduce((t, s) => t + s.invoices, 0),
    discs: result.reduce((t, s) => t + s.discs, 0),
    suppliers: result,
  };
}
