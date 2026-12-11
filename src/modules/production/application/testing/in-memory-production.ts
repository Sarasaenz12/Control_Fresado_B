import { Conflict } from '../../../../common/errors/domain-error.js';
import {
  OrderDirectory,
  ProductionRepository,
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
}
