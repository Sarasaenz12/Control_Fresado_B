import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { ProductionRepository, type MoveInput } from '../application/ports.js';

const stateChanged = () =>
  new Conflict(
    'Otro cambio se adelantó: recarga el tablero.',
    'PRODUCTION_STATE_CHANGED',
  );

@Injectable()
export class PrismaProductionRepository extends ProductionRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  listStates() {
    return this.prisma.procedureProduction.findMany({
      select: { procedureId: true, state: true, updatedAt: true },
    });
  }

  async listChanges(filter: { from: Date; to: Date; changedById?: string }) {
    const rows = await this.prisma.productionChange.findMany({
      where: {
        changedAt: { gte: filter.from, lt: filter.to },
        changedById: filter.changedById,
      },
      orderBy: { changedAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      procedureId: r.procedureId,
      from: r.fromState,
      to: r.toState,
      reason: r.reason,
      changedById: r.changedById,
      changedAt: r.changedAt,
    }));
  }

  findState(procedureId: string) {
    return this.prisma.procedureProduction.findUnique({
      where: { procedureId },
      select: { procedureId: true, state: true, updatedAt: true },
    });
  }

  async move(input: MoveInput) {
    const data = {
      state: input.to,
      updatedAt: input.at,
      updatedById: input.changedById,
    };
    // Cambio de estado + historial en una sola transacción: no hay cambio sin rastro ni rastro sin cambio.
    await this.prisma
      .$transaction(async (tx) => {
        // El filtro por estado anterior es el candado: si otra petición se adelantó, no se pisa (count = 0).
        const { count } = await tx.procedureProduction.updateMany({
          where: { procedureId: input.procedureId, state: input.from },
          data,
        });
        if (count === 0) {
          // Sin fila el procedimiento está en Recibida: el primer movimiento la crea.
          if (input.from !== 'RECEIVED') throw stateChanged();
          await tx.procedureProduction.create({
            data: {
              procedureId: input.procedureId,
              orderId: input.orderId,
              ...data,
            },
          });
        }
        await tx.productionChange.create({
          data: {
            orderId: input.orderId,
            procedureId: input.procedureId,
            fromState: input.from,
            toState: input.to,
            reason: input.reason,
            changedById: input.changedById,
            changedAt: input.at,
          },
        });
        await writeAudit(tx, {
          action: 'PRODUCTION_STATE_CHANGED',
          entity: 'OrderProcedure',
          entityId: input.procedureId,
          before: { state: input.from },
          after: { state: input.to, orderId: input.orderId },
          reason: input.reason,
        });
      })
      .catch((error: unknown) => {
        // Dos primeros movimientos simultáneos: la segunda inserción choca con la fila que acaba de nacer.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw stateChanged();
        }
        throw error;
      });
    return {
      procedureId: input.procedureId,
      state: input.to,
      updatedAt: input.at,
    };
  }
}
