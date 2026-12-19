import type { Area } from '../domain/verification.js';
import type { OrderDirectory } from './directories.js';

/** Lo que una lista de varias órdenes muestra de cada fila: su orden y su procedimiento. */
export interface OrderLabels {
  orderNumber: string;
  client: string;
  area: Area;
  workType: string;
}

/**
 * Le pone a cada fila (una verificación, un reproceso) el número, el cliente y el área de su orden y el trabajo de su
 * procedimiento. Pide cada orden una sola vez; las filas de una orden que ya no existe se omiten.
 */
export async function withOrderLabels<
  R extends { orderId: string; procedureId: string },
  V,
>(
  rows: R[],
  orders: OrderDirectory,
  view: (row: R) => V,
): Promise<(V & OrderLabels)[]> {
  const found = new Map(
    await Promise.all(
      [...new Set(rows.map((r) => r.orderId))].map(
        async (id) => [id, await orders.get(id)] as const,
      ),
    ),
  );
  return rows.flatMap((r) => {
    const order = found.get(r.orderId);
    if (!order) return [];
    return [
      {
        ...view(r),
        orderNumber: order.number,
        client: order.client,
        area: order.area,
        workType:
          order.procedures.find((p) => p.id === r.procedureId)?.workType ?? '',
      },
    ];
  });
}
