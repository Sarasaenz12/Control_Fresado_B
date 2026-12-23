import { Conflict } from '../../../../common/errors/domain-error.js';
import {
  OrderDirectory,
  ProductionRepository,
  UserDirectory,
  type MoveInput,
  type OrderSnapshot,
  type StateRow,
} from '../ports.js';

export class InMemoryProduction extends ProductionRepository {
  readonly rows = new Map<string, StateRow>();
  /** Historial de cambios (solo se agrega). */
  readonly changes: MoveInput[] = [];

  listStates() {
    return Promise.resolve([...this.rows.values()].map((r) => ({ ...r })));
  }

  listChanges(filter: { from: Date; to: Date; changedById?: string }) {
    return Promise.resolve(
      this.changes
        .filter(
          (c) =>
            c.at >= filter.from &&
            c.at < filter.to &&
            (!filter.changedById || c.changedById === filter.changedById),
        )
        .map((c, i) => ({
          id: `chg-${i + 1}`,
          orderId: c.orderId,
          procedureId: c.procedureId,
          from: c.from,
          to: c.to,
          reason: c.reason,
          changedById: c.changedById,
          changedAt: c.at,
        })),
    );
  }

  findState(procedureId: string) {
    const row = this.rows.get(procedureId);
    return Promise.resolve(row ? { ...row } : null);
  }

  move(input: MoveInput) {
    const current = this.rows.get(input.procedureId)?.state ?? 'RECEIVED';
    if (current !== input.from) {
      return Promise.reject(
        new Conflict('Otro cambio se adelantó.', 'PRODUCTION_STATE_CHANGED'),
      );
    }
    const row = {
      procedureId: input.procedureId,
      state: input.to,
      updatedAt: input.at,
    };
    this.rows.set(input.procedureId, row);
    this.changes.push({ ...input });
    return Promise.resolve({ ...row });
  }
}

export class InMemoryUserDirectory extends UserDirectory {
  constructor(
    private readonly users: Record<string, string>,
    private readonly activeTechnicians: { id: string; name: string }[] = [],
  ) {
    super();
  }
  technicians() {
    return Promise.resolve(this.activeTechnicians);
  }
  names(ids: string[]) {
    return Promise.resolve(
      new Map(
        ids.filter((id) => id in this.users).map((id) => [id, this.users[id]]),
      ),
    );
  }
}

export class InMemoryOrderDirectory extends OrderDirectory {
  constructor(private readonly orders: OrderSnapshot[]) {
    super();
  }
  listAll() {
    return Promise.resolve(this.orders);
  }
  get(orderId: string) {
    return Promise.resolve(this.orders.find((o) => o.id === orderId) ?? null);
  }
  /** Asignaciones pedidas al módulo de órdenes. */
  readonly assigned: { orderId: string; technicianId: string }[] = [];
  assignTechnician(orderId: string, technicianId: string) {
    this.assigned.push({ orderId, technicianId });
    return Promise.resolve();
  }
  /** Cancelaciones pedidas al módulo de órdenes. */
  readonly cancelled: {
    orderId: string;
    reason: string;
    changedById: string;
  }[] = [];
  cancel(orderId: string, reason: string, changedById: string) {
    this.cancelled.push({ orderId, reason, changedById });
    return Promise.resolve();
  }
}
