import { Conflict } from '../../../../common/errors/domain-error.js';
import {
  DiscDirectory,
  OrderDirectory,
  type DiscTarget,
} from '../directories.js';
import {
  ReprocessRepository,
  type NewReprocess,
  type ReprocessRecord,
} from '../reprocess-repository.js';
import {
  VerificationRepository,
  type DiscrepancyAudit,
  type DiscrepancyEvent,
  type NewVerification,
  type RevertInput,
  type VerificationRecord,
} from '../verification-repository.js';
import type { Area, Authorization } from '../../domain/verification.js';

export class InMemoryVerifications extends VerificationRepository {
  readonly rows: VerificationRecord[] = [];
  /** Lo que iría al historial como cambio de discrepancia. */
  readonly discrepancyChanges: DiscrepancyAudit[] = [];

  /** Un día por cambio, desde el 1 de diciembre. */
  listDiscrepancyEvents(): Promise<DiscrepancyEvent[]> {
    return Promise.resolve(
      this.discrepancyChanges
        .map((c, i) => ({ ...c, at: new Date(Date.UTC(2026, 11, i + 1)) }))
        .reverse(),
    );
  }

  findDiscIds(ids: string[]) {
    return Promise.resolve(
      new Map(
        this.rows
          .filter((r) => ids.includes(r.id))
          .map((r) => [r.id, r.discId]),
      ),
    );
  }

  createMany(inputs: NewVerification[], discrepancy?: DiscrepancyAudit | null) {
    const exists = (input: NewVerification) =>
      this.rows.some(
        (r) =>
          r.procedureId === input.procedureId &&
          r.discId === input.discId &&
          r.revertedAt === null,
      );
    if (inputs.some(exists)) {
      return Promise.reject(
        new Conflict('Ya se confirmó.', 'VERIFICATION_EXISTS'),
      );
    }
    const created = inputs.map((input, i) => ({
      id: `ver-${this.rows.length + i + 1}`,
      ...input,
      revertedAt: null,
      revertedById: null,
      revertReason: null,
    }));
    this.rows.push(...created);
    if (discrepancy) this.discrepancyChanges.push(discrepancy);
    return Promise.resolve(created.map((r) => ({ ...r })));
  }

  findById(id: string) {
    const row = this.rows.find((r) => r.id === id);
    return Promise.resolve(row ? { ...row } : null);
  }

  listByOrder(orderId: string) {
    return Promise.resolve(
      this.rows.filter((r) => r.orderId === orderId).map((r) => ({ ...r })),
    );
  }

  listActive() {
    return Promise.resolve(
      this.rows.filter((r) => r.revertedAt === null).map((r) => ({ ...r })),
    );
  }

  listByDisc(discId: string) {
    return Promise.resolve(
      this.rows
        .filter((r) => r.discId === discId)
        .reverse()
        .map((r) => ({ ...r })),
    );
  }

  revert({ id, reason, revertedById, at, discrepancy }: RevertInput) {
    const row = this.rows.find((r) => r.id === id);
    if (!row || row.revertedAt) {
      return Promise.reject(
        new Conflict('Ya se revirtió.', 'ALREADY_REVERTED'),
      );
    }
    Object.assign(row, { revertedAt: at, revertedById, revertReason: reason });
    if (discrepancy) this.discrepancyChanges.push(discrepancy);
    return Promise.resolve({ ...row });
  }
}

export class InMemoryOrderDirectory extends OrderDirectory {
  constructor(
    private readonly orders: {
      id: string;
      number?: string;
      client?: string;
      receivedAt?: Date;
      area: Area;
      procedures: {
        id: string;
        workType: string;
        pieces: number;
        authorization: Authorization;
      }[];
    }[],
  ) {
    super();
  }

  /**
   * Número, cliente y llegada son opcionales en las pruebas: por defecto, el id, «Cliente» y un día por posición
   * (la última orden de la lista es la más reciente).
   */
  get(orderId: string) {
    const index = this.orders.findIndex((o) => o.id === orderId);
    return Promise.resolve(index < 0 ? null : this.snapshot(index));
  }

  listAll() {
    return Promise.resolve(this.orders.map((_, i) => this.snapshot(i)));
  }

  private snapshot(index: number) {
    return {
      number: this.orders[index].id,
      client: 'Cliente',
      receivedAt: new Date(Date.UTC(2026, 11, index + 1)),
      ...this.orders[index],
    };
  }

  find(orderId: string, procedureId: string) {
    const order = this.orders.find((o) => o.id === orderId);
    if (!order) return Promise.resolve(null);
    return Promise.resolve({
      orderId: order.id,
      orderArea: order.area,
      procedure: order.procedures.find((p) => p.id === procedureId) ?? null,
    });
  }
}

export class InMemoryDiscDirectory extends DiscDirectory {
  constructor(private readonly discs: DiscTarget[]) {
    super();
  }

  find(id: string) {
    return Promise.resolve(this.discs.find((d) => d.id === id) ?? null);
  }
}

export class InMemoryReprocesses extends ReprocessRepository {
  readonly rows: ReprocessRecord[] = [];

  createMany(inputs: NewReprocess[]) {
    const created = inputs.map((input, i) => ({
      id: `rep-${this.rows.length + i + 1}`,
      ...input,
      revertedAt: null,
      revertedById: null,
      revertReason: null,
    }));
    this.rows.push(...created);
    return Promise.resolve(created.map((r) => ({ ...r })));
  }

  listByOrder(orderId: string) {
    return Promise.resolve(
      this.rows.filter((r) => r.orderId === orderId).map((r) => ({ ...r })),
    );
  }

  findById(id: string) {
    const row = this.rows.find((r) => r.id === id);
    return Promise.resolve(row ? { ...row } : null);
  }

  listAll() {
    return Promise.resolve([...this.rows].reverse().map((r) => ({ ...r })));
  }

  listByDisc(discId: string) {
    return this.listAll().then((rows) =>
      rows.filter((r) => r.discId === discId),
    );
  }

  revert({ id, reason, revertedById, at }: RevertInput) {
    const row = this.rows.find((r) => r.id === id);
    if (!row || row.revertedAt) {
      return Promise.reject(
        new Conflict('Ya se revirtió.', 'ALREADY_REVERTED'),
      );
    }
    Object.assign(row, { revertedAt: at, revertedById, revertReason: reason });
    return Promise.resolve({ ...row });
  }
}
