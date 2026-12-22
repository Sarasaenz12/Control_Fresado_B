import { Injectable } from '@nestjs/common';
import { DiscsLookup } from '../../discs/index.js';
import { OrdersLookup, type OrderRecord } from '../../orders/index.js';
import { VerificationLookup } from '../../verification/index.js';
import { MillingSource, type MilledPieces } from '../application/ports.js';

/**
 * Une las verificaciones vigentes con su orden (tipo de trabajo y área actual) y su disco (material). Las de una
 * orden cancelada no cuentan como producción.
 */
@Injectable()
export class LookupMillingSource extends MillingSource {
  constructor(
    private readonly verifications: VerificationLookup,
    private readonly orders: OrdersLookup,
    private readonly discs: DiscsLookup,
  ) {
    super();
  }

  async listValid(from: Date, to: Date): Promise<MilledPieces[]> {
    const orders = new Map<string, OrderRecord | null>();
    const materials = new Map<string, string | null>();
    const result: MilledPieces[] = [];
    for (const v of await this.verifications.listValidBetween(from, to)) {
      if (!orders.has(v.orderId)) {
        orders.set(v.orderId, await this.orders.findById(v.orderId));
      }
      if (!materials.has(v.discId)) {
        materials.set(v.discId, await this.discs.findMaterial(v.discId));
      }
      const order = orders.get(v.orderId);
      const procedure = order?.procedures.find((p) => p.id === v.procedureId);
      const material = materials.get(v.discId);
      // Las claves foráneas garantizan que existen; si no, no se inventa un dato: no se cuenta.
      if (!order || !procedure || !material) continue;
      // Una orden cancelada no cuenta en la producción del cliente; su gasto de disco sigue en los reportes de discos.
      if (order.cancellation) continue;
      result.push({
        at: v.verifiedAt,
        material,
        procedure: procedure.workType,
        area: order.area,
        pieces: v.pieces,
      });
    }
    return result;
  }
}
