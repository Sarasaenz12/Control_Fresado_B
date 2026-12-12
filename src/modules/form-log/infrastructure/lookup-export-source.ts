import { Injectable } from '@nestjs/common';
import { DiscsLookup, type DiscExportInfo } from '../../discs/index.js';
import { OrdersLookup, type OrderRecord } from '../../orders/index.js';
import { VerificationLookup } from '../../verification/index.js';
import type { FormRowInput } from '../domain/form-row.js';
import { ExportSource } from '../application/ports.js';

/**
 * Arma lo que lleva cada fila juntando verificación, orden y disco por sus APIs públicas (no toca sus tablas).
 * Si a un fresado le falta un dato (orden o disco inexistente, disco sin número) no se escribe a medias: se cuenta
 * como `unresolved` y se reintenta en la próxima corrida.
 */
@Injectable()
export class LookupExportSource extends ExportSource {
  constructor(
    private readonly verifications: VerificationLookup,
    private readonly orders: OrdersLookup,
    private readonly discs: DiscsLookup,
  ) {
    super();
  }

  async listSince(from: Date, skipKeys: Set<string>) {
    const pending = (await this.verifications.listSince(from)).filter(
      (m) => !skipKeys.has(`${m.kind}:${m.id}`),
    );
    const orders = new Map<string, OrderRecord | null>();
    const discs = new Map<string, DiscExportInfo | null>();
    const rows: FormRowInput[] = [];
    let unresolved = 0;

    for (const m of pending) {
      if (!orders.has(m.orderId))
        orders.set(m.orderId, await this.orders.findById(m.orderId));
      if (!discs.has(m.discId))
        discs.set(m.discId, await this.discs.findExportInfo(m.discId));
      const order = orders.get(m.orderId);
      const disc = discs.get(m.discId);
      const procedure = order?.procedures.find((p) => p.id === m.procedureId);
      if (!order || !procedure || !disc || disc.number === null) {
        unresolved += 1;
        continue;
      }
      rows.push({
        kind: m.kind,
        id: m.id,
        at: m.at,
        discNumber: disc.number,
        orderNumber: order.number,
        client: order.client,
        pieces: m.pieces,
        workType: procedure.workType,
        area: order.area,
        brand: disc.brand,
        color: procedure.color,
        teeth: procedure.teeth,
        discType: disc.discType,
        height: disc.height,
        reason: m.reason,
      });
    }
    return { rows, unresolved };
  }
}
