import {
  BusinessRuleViolation,
  NotFound,
} from '../../../common/errors/domain-error.js';
import {
  findItemsProblem,
  normalizeInvoiceNumber,
  type IntakeItem,
} from '../domain/intake.js';
import { formatSize } from '../domain/size.js';
import { CatalogRepository } from './catalog-repository.js';
import { CatalogsService } from './catalogs.service.js';
import { IntakeRepository, type IntakeRecord } from './intake-repository.js';
import { ReferenceRepository } from './reference-repository.js';

export interface CreateIntakeInput {
  /** Nombre del proveedor: si es nuevo se agrega al catálogo. */
  supplier: string;
  invoiceNumber: string;
  /** `AAAA-MM-DD`. */
  date: string;
  items: IntakeItem[];
}

/** Lo que sale por la API de un ingreso. */
export interface IntakeView {
  id: string;
  supplier: string;
  invoiceNumber: string;
  date: string;
  total: number;
  items: { referenceId: string; name: string; quantity: number }[];
  /** Documento de la factura, si se subió (la descarga es aparte). */
  attachment: { name: string; mimeType: string; size: number } | null;
}

export type IntakeSummary = Omit<IntakeView, 'items' | 'attachment'>;

export class IntakesService {
  constructor(
    private readonly intakes: IntakeRepository,
    private readonly references: ReferenceRepository,
    private readonly catalogRepo: CatalogRepository,
    private readonly catalogs: CatalogsService,
  ) {}

  /**
   * Registra la compra: aumenta el stock creando un disco disponible por unidad (todo en una transacción)
   * y deja cada disco ligado a su ingreso de origen.
   */
  async create(input: CreateIntakeInput): Promise<IntakeView> {
    const problem = findItemsProblem(input.items);
    if (problem) throw new BusinessRuleViolation(problem.message, problem.code);
    await this.ensureReferencesUsable(input.items);

    // El proveedor se crea al final de las validaciones: un ingreso rechazado no ensucia el catálogo.
    const supplier = await this.catalogs.findOrCreate(
      'SUPPLIER',
      input.supplier,
    );
    const created = await this.intakes.create({
      supplierId: supplier.id,
      invoiceNumber: normalizeInvoiceNumber(input.invoiceNumber),
      date: input.date,
      items: input.items,
    });
    return this.toView(created);
  }

  async list(): Promise<IntakeSummary[]> {
    const rows = await this.intakes.list();
    const suppliers = await this.names('SUPPLIER');
    return rows
      .sort(
        (a, b) =>
          b.date.localeCompare(a.date) ||
          b.invoiceNumber.localeCompare(a.invoiceNumber),
      )
      .map((r) => ({
        id: r.id,
        supplier: suppliers.get(r.supplierId) ?? '',
        invoiceNumber: r.invoiceNumber,
        date: r.date,
        total: totalOf(r),
      }));
  }

  async get(id: string): Promise<IntakeView> {
    const row = await this.intakes.findById(id);
    if (!row) throw new NotFound('El ingreso no existe.', 'INTAKE_NOT_FOUND');
    return this.toView(row);
  }

  private async ensureReferencesUsable(items: IntakeItem[]) {
    for (const { referenceId } of items) {
      const reference = await this.references.findById(referenceId);
      if (!reference?.active) {
        throw new BusinessRuleViolation(
          'Una de las referencias no existe o está desactivada.',
          'REFERENCE_INVALID',
          { referenceId },
        );
      }
    }
  }

  private async toView(row: IntakeRecord): Promise<IntakeView> {
    const [suppliers, colors] = await Promise.all([
      this.names('SUPPLIER'),
      this.names('COLOR'),
    ]);
    const items = await Promise.all(
      row.items.map(async ({ referenceId, quantity }) => {
        const ref = await this.references.findById(referenceId);
        const name = ref
          ? formatSize(ref.diameter, ref.height, colors.get(ref.colorId) ?? '')
          : '';
        return { referenceId, name, quantity };
      }),
    );
    return {
      id: row.id,
      supplier: suppliers.get(row.supplierId) ?? '',
      invoiceNumber: row.invoiceNumber,
      date: row.date,
      total: totalOf(row),
      items,
      attachment: row.attachment
        ? {
            name: row.attachment.name,
            mimeType: row.attachment.mimeType,
            size: row.attachment.size,
          }
        : null,
    };
  }

  private async names(kind: 'SUPPLIER' | 'COLOR') {
    const items = await this.catalogRepo.list(kind, { includeInactive: true });
    return new Map(items.map((i) => [i.id, i.name]));
  }
}

const totalOf = (row: IntakeRecord) =>
  row.items.reduce((sum, i) => sum + i.quantity, 0);
