import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { formatSize } from '../../inventory/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  DiscRepository,
  type DeliveryInput,
  type DiscFilter,
  type ReturnInput,
} from '../application/disc-repository.js';
import type { DiscRecord } from '../domain/disc.js';
import { statusAfterReturn } from '../domain/disc-return.js';
import type { DiscSeries } from '../domain/disc-number.js';

const withReference = {
  reference: {
    select: { diameter: true, height: true, color: { select: { name: true } } },
  },
} as const;
type DiscRow = Prisma.DiscGetPayload<{ include: typeof withReference }>;

const toRecord = (row: DiscRow): DiscRecord => ({
  id: row.id,
  referenceId: row.referenceId,
  referenceName: formatSize(
    row.reference.diameter,
    row.reference.height,
    row.reference.color.name,
  ),
  status: row.status,
  series: row.series,
  sequence: row.sequence,
  historicalCode: row.historicalCode,
});

@Injectable()
export class PrismaDiscRepository extends DiscRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filter: DiscFilter) {
    const rows = await this.prisma.disc.findMany({
      where: {
        status: filter.status,
        referenceId: filter.referenceId,
        ...(filter.unnumbered ? { series: null } : {}),
      },
      include: withReference,
      orderBy: [
        { series: 'asc' },
        { sequence: 'asc' },
        { createdAt: 'asc' },
        { id: 'asc' },
      ],
    });
    return rows.map(toRecord);
  }

  async findById(id: string) {
    const row = await this.prisma.disc.findUnique({
      where: { id },
      include: withReference,
    });
    return row ? toRecord(row) : null;
  }

  async highestSequence(series: DiscSeries) {
    const result = await this.prisma.disc.aggregate({
      where: { series },
      _max: { sequence: true },
    });
    return result._max.sequence;
  }

  async assignNumber(id: string, series: DiscSeries, sequence: number) {
    try {
      // `series: null` en el filtro: si otra petición numeró este disco antes, no se pisa (count = 0).
      const { count } = await this.prisma.disc.updateMany({
        where: { id, series: null },
        data: { series, sequence },
      });
      if (count === 0) {
        throw new Conflict(
          'El disco ya tiene número; para cambiarlo usa la corrección.',
          'DISC_ALREADY_NUMBERED',
        );
      }
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ese número ya está en uso en la serie.',
          'NUMBER_TAKEN',
        );
      }
      throw error;
    }
    return (await this.findById(id))!;
  }

  async setHistoricalCode(id: string, code: string | null) {
    try {
      await this.prisma.disc.update({
        where: { id },
        data: { historicalCode: code },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ese código histórico ya es de otro disco.',
          'HISTORICAL_CODE_TAKEN',
        );
      }
      throw error;
    }
    return (await this.findById(id))!;
  }

  async deliver({ discId, recipientId, deliveredById, at }: DeliveryInput) {
    return this.prisma.$transaction(async (tx) => {
      // El filtro por estado es el candado: si otra petición entregó el disco antes, no cuenta ninguna fila.
      const { count } = await tx.disc.updateMany({
        where: { id: discId, status: 'AVAILABLE', series: { not: null } },
        data: { status: 'IN_USE' },
      });
      if (count === 0) {
        throw new Conflict(
          'El disco ya no está disponible.',
          'DISC_NOT_AVAILABLE',
        );
      }
      await tx.discUse.create({
        data: { discId, recipientId, deliveredById, deliveredAt: at },
      });
      return toRecord(
        await tx.disc.findUniqueOrThrow({
          where: { id: discId },
          include: withReference,
        }),
      );
    });
  }

  async findOpenUse(discId: string) {
    return this.prisma.discUse.findFirst({
      where: { discId, endedAt: null },
      select: { deliveredAt: true },
    });
  }

  async returnDisc({ discId, endDate, outcome, returnedById }: ReturnInput) {
    return this.prisma.$transaction(async (tx) => {
      // El filtro por estado es el candado: si otra petición devolvió el disco antes, no cuenta ninguna fila.
      const moved = await tx.disc.updateMany({
        where: { id: discId, status: 'IN_USE' },
        data: { status: statusAfterReturn(outcome) },
      });
      const closed = await tx.discUse.updateMany({
        where: { discId, endedAt: null },
        data: { endedAt: new Date(endDate), outcome, returnedById },
      });
      if (moved.count === 0 || closed.count === 0) {
        // Al lanzar se deshace la transacción completa: no queda el estado cambiado sin cerrar el periodo.
        throw new Conflict('El disco ya no está en uso.', 'DISC_NOT_IN_USE');
      }
      return toRecord(
        await tx.disc.findUniqueOrThrow({
          where: { id: discId },
          include: withReference,
        }),
      );
    });
  }
}
