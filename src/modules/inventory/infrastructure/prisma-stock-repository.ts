import { Injectable } from '@nestjs/common';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  StockRepository,
  type StockCount,
} from '../application/stock-repository.js';

/** La configuración del inventario es una sola fila. */
const SETTINGS_ID = 1;

@Injectable()
export class PrismaStockRepository extends StockRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async getGeneralMinStock() {
    const settings = await this.prisma.inventorySettings.findUnique({
      where: { id: SETTINGS_ID },
    });
    return settings?.minStock ?? null;
  }

  setGeneralMinStock(minStock: number | null) {
    return this.prisma.$transaction(async (tx) => {
      const where = { id: SETTINGS_ID };
      const current = await tx.inventorySettings.findUnique({ where });
      await tx.inventorySettings.upsert({
        where,
        create: { ...where, minStock },
        update: { minStock },
      });
      await writeAudit(tx, {
        action: 'GENERAL_MIN_STOCK_SET',
        entity: 'InventorySettings',
        entityId: String(SETTINGS_ID),
        before: { minStock: current?.minStock ?? null },
        after: { minStock },
      });
    });
  }

  /** Una sola consulta agrupada (no una por referencia). Los discos eliminados no cuentan. */
  async countByReference() {
    const groups = await this.prisma.disc.groupBy({
      by: ['referenceId', 'status'],
      where: { status: { not: 'DELETED' } },
      _count: { _all: true },
    });
    const result = new Map<string, StockCount>();
    for (const g of groups) {
      const row = result.get(g.referenceId) ?? {
        available: 0,
        inUse: 0,
        retired: 0,
      };
      if (g.status === 'AVAILABLE') row.available = g._count._all;
      else if (g.status === 'IN_USE') row.inUse = g._count._all;
      else if (g.status === 'RETIRED') row.retired = g._count._all;
      result.set(g.referenceId, row);
    }
    return result;
  }
}
