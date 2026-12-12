import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Conflict } from '../../../common/errors/domain-error.js';
import { writeAudit } from '../../audit/index.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  VerificationRepository,
  type NewVerification,
} from '../application/verification-repository.js';

@Injectable()
export class PrismaVerificationRepository extends VerificationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(input: NewVerification) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.verification.create({ data: input });
        await writeAudit(tx, {
          action: 'VERIFICATION_CREATED',
          entity: 'Verification',
          entityId: created.id,
          after: {
            orderId: created.orderId,
            procedureId: created.procedureId,
            discId: created.discId,
            pieces: created.pieces,
            areaWarning: created.areaWarning,
          },
        });
        return created;
      });
    } catch (error) {
      // La restricción única (procedimiento, disco) es el candado: dos confirmaciones simultáneas no pasan las dos.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new Conflict(
          'Ese procedimiento ya se confirmó con ese disco.',
          'VERIFICATION_EXISTS',
        );
      }
      throw error;
    }
  }

  findById(id: string) {
    return this.prisma.verification.findUnique({ where: { id } });
  }

  listByOrder(orderId: string) {
    return this.prisma.verification.findMany({
      where: { orderId },
      orderBy: { verifiedAt: 'asc' },
    });
  }
}
