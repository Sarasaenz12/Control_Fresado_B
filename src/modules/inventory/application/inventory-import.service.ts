import {
  BusinessRuleViolation,
  Conflict,
} from '../../../common/errors/domain-error.js';
import {
  extractBlocks,
  readRow,
  type ImportBlock,
  type ReviewReason,
} from '../domain/inventory-import.js';
import { normalizeCatalogName } from '../domain/catalog.js';
import { normalizeInvoiceNumber } from '../domain/intake.js';
import { formatSize } from '../domain/size.js';
import { CatalogRepository } from './catalog-repository.js';
import { IntakeRepository } from './intake-repository.js';
import { IntakesService } from './intakes.service.js';
import { ReferenceRepository } from './reference-repository.js';
import { ReferencesService } from './references.service.js';
import { SpreadsheetReader } from './spreadsheet-reader.js';

/** Qué material, marca y tipo de disco corresponden a cada tabla del Excel (lo elige Camila; el archivo no lo dice). */
export interface BlockMapping {
  materialId: string;
  brandId: string;
  discTypeId: string;
}

export interface ImportOptions {
  /** Fecha que se registra en los ingresos importados: el Excel no trae la fecha de compra. `AAAA-MM-DD`. */
  date: string;
  /** Por título de tabla. Una tabla sin asignar va completa a revisión. */
  mappings: Record<string, BlockMapping>;
}

export type ImportReviewReason =
  ReviewReason | 'BLOCK_UNMAPPED' | 'COLOR_UNKNOWN' | 'REFERENCE_INACTIVE';

export interface ReviewItem {
  row: number;
  block: string;
  reason: ImportReviewReason;
  size: string;
  invoice: string;
}

export interface PlannedIntake {
  supplier: string;
  invoiceNumber: string;
  total: number;
  alreadyImported: boolean;
  items: { name: string; quantity: number; newReference: boolean }[];
}

export interface ImportPreview {
  blocks: { title: string; rows: number; mapped: boolean }[];
  intakes: PlannedIntake[];
  review: ReviewItem[];
  totals: {
    rows: number;
    ready: number;
    review: number;
    alreadyImported: number;
  };
}

export interface ImportResult {
  intakesCreated: number;
  discsCreated: number;
  referencesCreated: number;
  alreadyImported: number;
  review: number;
}

/** Identidad de una referencia lista para existir (todo resuelto a ids, sin inventar nada). */
interface RefIdentity {
  materialId: string;
  brandId: string;
  discTypeId: string;
  colorId: string;
  diameter: number;
  height: number;
}

interface Plan {
  blocks: ImportPreview['blocks'];
  review: ReviewItem[];
  rows: number;
  intakes: {
    supplier: string;
    invoiceNumber: string;
    alreadyImported: boolean;
    lines: {
      identity: RefIdentity;
      name: string;
      quantity: number;
      referenceId: string | null;
    }[];
  }[];
}

const ZIP_SIGNATURE = [0x50, 0x4b, 0x03, 0x04]; // un .xlsx es un zip

/**
 * Importación inicial del inventario desde el Excel de Camila.
 * Vista previa (no escribe) y aplicar (escribe) comparten el mismo plan, calculado desde el archivo cada vez:
 * así lo que se confirma es exactamente lo que se vio. Reimportar no duplica porque cada ingreso es único por
 * proveedor y factura.
 */
export class InventoryImportService {
  constructor(
    private readonly sheets: SpreadsheetReader,
    private readonly catalogRepo: CatalogRepository,
    private readonly referenceRepo: ReferenceRepository,
    private readonly referencesService: ReferencesService,
    private readonly intakeRepo: IntakeRepository,
    private readonly intakesService: IntakesService,
    private readonly maxBytes: number,
  ) {}

  async preview(file: Buffer, options: ImportOptions): Promise<ImportPreview> {
    const plan = await this.plan(file, options);
    const intakes: PlannedIntake[] = plan.intakes.map((i) => ({
      supplier: i.supplier,
      invoiceNumber: i.invoiceNumber,
      total: i.lines.reduce((sum, l) => sum + l.quantity, 0),
      alreadyImported: i.alreadyImported,
      items: i.lines.map((l) => ({
        name: l.name,
        quantity: l.quantity,
        newReference: l.referenceId === null,
      })),
    }));
    const ready = intakes.reduce((sum, i) => sum + i.total, 0);
    return {
      blocks: plan.blocks,
      intakes,
      review: plan.review,
      totals: {
        rows: plan.rows,
        ready,
        review: plan.review.length,
        alreadyImported: intakes.filter((i) => i.alreadyImported).length,
      },
    };
  }

  async apply(file: Buffer, options: ImportOptions): Promise<ImportResult> {
    const plan = await this.plan(file, options);
    const result: ImportResult = {
      intakesCreated: 0,
      discsCreated: 0,
      referencesCreated: 0,
      alreadyImported: 0,
      review: plan.review.length,
    };
    for (const intake of plan.intakes) {
      if (intake.alreadyImported) {
        result.alreadyImported++;
        continue;
      }
      const items: { referenceId: string; quantity: number }[] = [];
      for (const line of intake.lines) {
        let referenceId = line.referenceId;
        if (!referenceId) {
          referenceId = (await this.referencesService.create(line.identity)).id;
          result.referencesCreated++;
          line.referenceId = referenceId; // otro ingreso del mismo archivo la reutiliza
        }
        items.push({ referenceId, quantity: line.quantity });
      }
      try {
        await this.intakesService.create({
          supplier: intake.supplier,
          invoiceNumber: intake.invoiceNumber,
          date: options.date,
          items,
        });
        result.intakesCreated++;
        result.discsCreated += items.reduce((sum, i) => sum + i.quantity, 0);
      } catch (error) {
        // Otra importación la registró entre la vista previa y ahora: se cuenta como ya importada.
        if (error instanceof Conflict && error.code === 'INVOICE_EXISTS')
          result.alreadyImported++;
        else throw error;
      }
    }
    return result;
  }

  private async plan(file: Buffer, options: ImportOptions): Promise<Plan> {
    const blocks = await this.readBlocks(file);
    await this.ensureMappingsUsable(blocks, options);

    const review: ReviewItem[] = [];
    const reviewRow = (
      block: ImportBlock,
      row: ImportBlock['rows'][number],
      reason: ImportReviewReason,
    ) =>
      review.push({
        row: row.row,
        block: block.title,
        reason,
        size: row.sizeText,
        invoice: row.invoiceText,
      });

    const colorCache = new Map<string, string | null>();
    const colorId = async (color: string) => {
      if (!colorCache.has(color)) {
        const found = await this.catalogRepo.findByKey(
          'COLOR',
          normalizeCatalogName('COLOR', color).key,
        );
        colorCache.set(color, found?.active ? found.id : null);
      }
      return colorCache.get(color)!;
    };

    // proveedor + factura → líneas por referencia
    const groups = new Map<
      string,
      {
        supplier: string;
        invoiceNumber: string;
        lines: Map<string, Plan['intakes'][number]['lines'][number]>;
      }
    >();
    let rows = 0;
    for (const block of blocks) {
      const mapping = options.mappings[block.title];
      for (const row of block.rows) {
        rows++;
        if (!mapping) {
          reviewRow(block, row, 'BLOCK_UNMAPPED');
          continue;
        }
        const read = readRow(row);
        if (!read.ok) {
          reviewRow(block, row, read.reason);
          continue;
        }
        const color = await colorId(read.color);
        if (!color) {
          reviewRow(block, row, 'COLOR_UNKNOWN');
          continue;
        }
        const identity: RefIdentity = {
          ...mapping,
          colorId: color,
          diameter: read.diameter,
          height: read.height,
        };
        const existing = await this.referenceRepo.findByIdentity(identity);
        if (existing && !existing.active) {
          reviewRow(block, row, 'REFERENCE_INACTIVE');
          continue;
        }
        const supplierKey = normalizeCatalogName('SUPPLIER', read.supplier).key;
        const invoiceNumber = normalizeInvoiceNumber(read.invoiceNumber);
        const groupKey = `${supplierKey}|${invoiceNumber}`;
        const group = groups.get(groupKey) ?? {
          supplier: read.supplier,
          invoiceNumber,
          lines: new Map(),
        };
        groups.set(groupKey, group);
        const lineKey = JSON.stringify(identity);
        const line = group.lines.get(lineKey) ?? {
          identity,
          name: formatSize(read.diameter, read.height, read.color),
          quantity: 0,
          referenceId: existing?.id ?? null,
        };
        line.quantity++;
        group.lines.set(lineKey, line);
      }
    }

    const intakes: Plan['intakes'] = [];
    for (const group of groups.values()) {
      const supplier = await this.catalogRepo.findByKey(
        'SUPPLIER',
        normalizeCatalogName('SUPPLIER', group.supplier).key,
      );
      const found = supplier
        ? await this.intakeRepo.findByInvoice(supplier.id, group.invoiceNumber)
        : null;
      intakes.push({
        supplier: group.supplier,
        invoiceNumber: group.invoiceNumber,
        alreadyImported: found !== null,
        lines: [...group.lines.values()],
      });
    }

    return {
      blocks: blocks.map((b) => ({
        title: b.title,
        rows: b.rows.length,
        mapped: b.title in options.mappings,
      })),
      review: review.sort(
        (a, b) =>
          blockOrder(blocks, a.block) - blockOrder(blocks, b.block) ||
          a.row - b.row,
      ),
      rows,
      intakes,
    };
  }

  private async readBlocks(file: Buffer): Promise<ImportBlock[]> {
    if (file.length > this.maxBytes) {
      throw new BusinessRuleViolation(
        'El archivo es demasiado grande.',
        'IMPORT_FILE_TOO_LARGE',
      );
    }
    if (!ZIP_SIGNATURE.every((byte, i) => file[i] === byte)) {
      throw new BusinessRuleViolation(
        'El archivo no es un Excel (.xlsx).',
        'IMPORT_FILE_INVALID',
      );
    }
    try {
      return (await this.sheets.read(file)).flatMap((grid) =>
        extractBlocks(grid),
      );
    } catch {
      throw new BusinessRuleViolation(
        'No se pudo leer el Excel; puede estar dañado.',
        'IMPORT_FILE_INVALID',
      );
    }
  }

  /** Cada asignación elegida debe apuntar a elementos del catálogo que existan y estén activos. */
  private async ensureMappingsUsable(
    blocks: ImportBlock[],
    options: ImportOptions,
  ) {
    const used = blocks
      .map((b) => options.mappings[b.title])
      .filter((m): m is BlockMapping => Boolean(m));
    for (const m of used) {
      for (const [kind, id] of [
        ['MATERIAL', m.materialId],
        ['BRAND', m.brandId],
        ['DISC_TYPE', m.discTypeId],
      ] as const) {
        const item = await this.catalogRepo.findById(kind, id);
        if (!item?.active) {
          throw new BusinessRuleViolation(
            'Una asignación apunta a un valor que no existe o está desactivado.',
            'CATALOG_ITEM_INVALID',
            { kind },
          );
        }
      }
    }
  }
}

const blockOrder = (blocks: ImportBlock[], title: string) =>
  blocks.findIndex((b) => b.title === title);
