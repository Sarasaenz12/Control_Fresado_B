import { Injectable } from '@nestjs/common';
import { DiscsLookup } from '../../discs/index.js';
import { InventoryLookup } from '../../inventory/index.js';
import { UsersLookup } from '../../users/index.js';
import { InventoryReportSource } from '../application/ports.js';

/** Une inventario, discos y usuarios por sus APIs públicas; no toca ninguna tabla. */
@Injectable()
export class LookupInventoryReportSource extends InventoryReportSource {
  constructor(
    private readonly inventory: InventoryLookup,
    private readonly discs: DiscsLookup,
    private readonly users: UsersLookup,
  ) {
    super();
  }

  stock(filter: { materialId?: string; referenceId?: string }) {
    return this.inventory.stock(filter);
  }

  references() {
    return this.inventory.listReferences();
  }

  purchases(from: string, to: string) {
    return this.inventory.listIntakes(from, to);
  }

  async uses() {
    const names = new Map<string, string>();
    const records = [];
    for (const u of await this.discs.listUses()) {
      if (!names.has(u.recipientId)) {
        names.set(
          u.recipientId,
          (await this.users.findById(u.recipientId))?.name ?? '',
        );
      }
      records.push({
        discNumber: u.discNumber,
        referenceId: u.referenceId,
        recipient: names.get(u.recipientId)!,
        deliveredAt: u.deliveredAt,
        endedOn: u.endedOn,
        outcome: u.outcome,
      });
    }
    return records;
  }
}
