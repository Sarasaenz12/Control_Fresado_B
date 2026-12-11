import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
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
    // El filtro por estado anterior es el candado: si otra petición se adelantó, no se pisa (count = 0).
    const { count } = await this.prisma.procedureProduction.updateMany({
      where: { procedureId: input.procedureId, state: input.from },
      data,
    });
    if (count === 0) {
      // Sin fila el procedimiento está en Recibida: el primer movimiento la crea.
      if (input.from !== 'RECEIVED') throw stateChanged();
      try {
        await this.prisma.procedureProduction.create({
          data: {
            procedureId: input.procedureId,
            orderId: input.orderId,
            ...data,
          },
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002'
        ) {
          throw stateChanged();
        }
        throw error;
      }
    }
    return {
      procedureId: input.procedureId,
      state: input.to,
      updatedAt: input.at,
    };
  }
}
