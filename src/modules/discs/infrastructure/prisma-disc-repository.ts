import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict, NotFound } from '../../../common/errors/domain-error.js';
import { formatSize } from '../../inventory/index.js';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  DiscRepository,
  type CorrectionInput,
  type DeliveryInput,
  type DiscFilter,
  type NewHistoricalDisc,
  type OpenUse,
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

const historicalCodeTaken = () =>
  new Conflict(
    'Ese código histórico ya es de otro disco.',
    'HISTORICAL_CODE_TAKEN',
  );

/** Columna de solo día → `AAAA-MM-DD`. */
const toDay = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;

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
    const [discs, burned] = await Promise.all([
      this.prisma.disc.aggregate({
        where: { series },
        _max: { sequence: true },
      }),
      this.prisma.burnedNumber.aggregate({
        where: { series },
        _max: { sequence: true },
      }),
    ]);
    const used = [discs._max.sequence, burned._max.sequence].filter(
      (n): n is number => n !== null,
    );
    return used.length ? Math.max(...used) : null;
  }

  async numberStatus(series: DiscSeries, sequence: number) {
    const key = { series_sequence: { series, sequence } };
    const [burned, disc] = await Promise.all([
      this.prisma.burnedNumber.findUnique({ where: key, select: { id: true } }),
      this.prisma.disc.findUnique({ where: key, select: { id: true } }),
    ]);
    if (burned) return 'BURNED' as const;
    return disc ? ('TAKEN' as const) : ('FREE' as const);
  }

  async assignNumber(id: string, series: DiscSeries, sequence: number) {
    return this.inFreeNumberTransaction(async (tx) => {
      await this.requireNotBurned(tx, series, sequence);
      // `series: null` en el filtro: si otra petición numeró este disco antes, no se pisa (count = 0).
      const { count } = await tx.disc.updateMany({
        where: { id, series: null },
        data: { series, sequence },
      });
      if (count === 0) {
        throw new Conflict(
          'El disco ya tiene número; para cambiarlo usa la corrección.',
          'DISC_ALREADY_NUMBERED',
        );
      }
      await writeAudit(tx, {
        action: 'DISC_NUMBER_ASSIGNED',
        entity: 'Disc',
        entityId: id,
        before: { series: null, sequence: null },
        after: { series, sequence },
      });
      return toRecord(
        await tx.disc.findUniqueOrThrow({
          where: { id },
          include: withReference,
        }),
      );
    });
  }

  async correctNumber({
    discId,
    series,
    sequence,
    reason,
    correctedById,
  }: CorrectionInput) {
    return this.inFreeNumberTransaction(async (tx) => {
      const current = await tx.disc.findUniqueOrThrow({
        where: { id: discId },
      });
      if (current.series === null || current.sequence === null) {
        throw new Conflict('El disco no tiene número.', 'DISC_NOT_NUMBERED');
      }
      await this.requireNotBurned(tx, series, sequence);
      // Quema el número viejo y mueve el disco: o ambas cosas o ninguna. La unicidad de (serie, secuencia) en
      // `Disc` rechaza un número de otro disco (P2002 → NUMBER_TAKEN).
      await tx.burnedNumber.create({
        data: {
          series: current.series,
          sequence: current.sequence,
          reason,
          discId,
          burnedById: correctedById,
        },
      });
      const { count } = await tx.disc.updateMany({
        where: {
          id: discId,
          series: current.series,
          sequence: current.sequence,
        },
        data: { series, sequence },
      });
      if (count === 0) {
        throw new Conflict(
          'El número del disco cambió; intenta de nuevo.',
          'NUMBER_TAKEN',
        );
      }
      await writeAudit(tx, {
        action: 'DISC_NUMBER_CORRECTED',
        entity: 'Disc',
        entityId: discId,
        before: { series: current.series, sequence: current.sequence },
        after: { series, sequence },
        reason,
      });
      return toRecord(
        await tx.disc.findUniqueOrThrow({
          where: { id: discId },
          include: withReference,
        }),
      );
    });
  }

  /** Un número quemado no vuelve a salir, ni asignado ni por corrección. */
  private async requireNotBurned(
    tx: Prisma.TransactionClient,
    series: DiscSeries,
    sequence: number,
  ) {
    const burned = await tx.burnedNumber.findUnique({
      where: { series_sequence: { series, sequence } },
    });
    if (burned) {
      throw new Conflict(
        'Ese número está quemado y no se reutiliza.',
        'NUMBER_BURNED',
      );
    }
  }

  /**
   * Transacción serializable: «está libre» (ni de otro disco ni quemado) y el cambio se deciden sobre la misma
   * foto, así dos peticiones simultáneas no se cuelan por el hueco entre leer y escribir.
   * Choque de unicidad (P2002) o de serialización (P2034) → `Conflict`.
   */
  private async inFreeNumberTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.$transaction(work, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || error.code === 'P2034')
      ) {
        throw new Conflict(
          'Ese número ya está en uso en la serie.',
          'NUMBER_TAKEN',
        );
      }
      throw error;
    }
  }

  async setHistoricalCode(id: string, code: string | null) {
    try {
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.disc.findUniqueOrThrow({
          where: { id },
          select: { historicalCode: true },
        });
        await tx.disc.update({ where: { id }, data: { historicalCode: code } });
        await writeAudit(tx, {
          action: 'DISC_HISTORICAL_CODE_SET',
          entity: 'Disc',
          entityId: id,
          before: { historicalCode: current.historicalCode },
          after: { historicalCode: code },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw historicalCodeTaken();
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
      await writeAudit(tx, {
        action: 'DISC_DELIVERED',
        entity: 'Disc',
        entityId: discId,
        before: { status: 'AVAILABLE' },
        after: { status: 'IN_USE', recipientId, deliveredById },
      });
      return toRecord(
        await tx.disc.findUniqueOrThrow({
          where: { id: discId },
          include: withReference,
        }),
      );
    });
  }

  async findOpenUse(discId: string): Promise<OpenUse | null> {
    const use = await this.prisma.discUse.findFirst({
      where: { discId, endedAt: null },
      select: { deliveredAt: true },
    });
    if (use) return use;
    const old = await this.prisma.historicalDisc.findFirst({
      where: { discId, endedOn: null },
      select: { deliveredOn: true },
    });
    return old && { deliveredOn: toDay(old.deliveredOn) };
  }

  registerHistorical({
    number,
    code,
    referenceId,
    status,
    area,
    deliveredOn,
    endedOn,
    notes,
  }: NewHistoricalDisc) {
    return this.inFreeNumberTransaction(async (tx) => {
      const reference = await tx.discReference.findUnique({
        where: { id: referenceId },
        select: { id: true },
      });
      if (!reference) {
        throw new NotFound('La referencia no existe.', 'REFERENCE_NOT_FOUND');
      }
      if (number)
        await this.requireNotBurned(tx, number.series, number.sequence);
      if (
        code !== null &&
        (await tx.disc.findUnique({ where: { historicalCode: code } }))
      ) {
        throw historicalCodeTaken();
      }
      const row = await tx.disc.create({
        data: {
          ...number,
          referenceId,
          status,
          historicalCode: code,
          historical: {
            create: {
              area,
              deliveredOn: deliveredOn && new Date(deliveredOn),
              endedOn: endedOn && new Date(endedOn),
              notes,
            },
          },
        },
        include: withReference,
      });
      await writeAudit(tx, {
        action: 'DISC_HISTORICAL_REGISTERED',
        entity: 'Disc',
        entityId: row.id,
        after: {
          series: row.series,
          sequence: row.sequence,
          historicalCode: code,
          status,
          area,
          deliveredOn,
          endedOn,
          notes,
        },
      });
      return toRecord(row);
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
      // Sin periodo abierto puede ser un disco histórico: su fecha final va en su ficha.
      const closedOld =
        closed.count === 0
          ? await tx.historicalDisc.updateMany({
              where: { discId, endedOn: null },
              data: { endedOn: new Date(endDate) },
            })
          : closed;
      if (moved.count === 0 || closedOld.count === 0) {
        // Al lanzar se deshace la transacción completa: no queda el estado cambiado sin cerrar el periodo.
        throw new Conflict('El disco ya no está en uso.', 'DISC_NOT_IN_USE');
      }
      await writeAudit(tx, {
        action: 'DISC_RETURNED',
        entity: 'Disc',
        entityId: discId,
        before: { status: 'IN_USE' },
        after: { status: statusAfterReturn(outcome), outcome, endDate },
      });
      return toRecord(
        await tx.disc.findUniqueOrThrow({
          where: { id: discId },
          include: withReference,
        }),
      );
    });
  }

  async findHistory(discId: string) {
    const disc = await this.prisma.disc.findUniqueOrThrow({
      where: { id: discId },
      select: {
        intake: {
          select: {
            id: true,
            invoiceNumber: true,
            date: true,
            supplier: { select: { name: true } },
          },
        },
        historical: true,
        uses: { orderBy: [{ deliveredAt: 'desc' }, { id: 'desc' }] },
      },
    });
    return {
      intake: disc.intake && {
        id: disc.intake.id,
        supplier: disc.intake.supplier.name,
        invoiceNumber: disc.intake.invoiceNumber,
        date: disc.intake.date.toISOString().slice(0, 10),
      },
      historical: disc.historical && {
        area: disc.historical.area,
        deliveredOn: toDay(disc.historical.deliveredOn),
        endedOn: toDay(disc.historical.endedOn),
        notes: disc.historical.notes,
      },
      uses: disc.uses.map((u) => ({
        deliveredAt: u.deliveredAt,
        recipientId: u.recipientId,
        deliveredById: u.deliveredById,
        endedOn: toDay(u.endedAt),
        outcome: u.outcome,
        returnedById: u.returnedById,
      })),
    };
  }
}
