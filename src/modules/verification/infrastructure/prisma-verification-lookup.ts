import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  VerificationLookup,
  type ValidVerification,
  type VerifiedMilling,
} from '../application/verification-lookup.js';

@Injectable()
export class PrismaVerificationLookup extends VerificationLookup {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  listValidBetween(from: Date, to: Date): Promise<ValidVerification[]> {
    return this.prisma.verification.findMany({
      where: { verifiedAt: { gte: from, lt: to }, revertedAt: null },
      select: {
        verifiedAt: true,
        orderId: true,
        procedureId: true,
        discId: true,
        pieces: true,
      },
    });
  }

  async validPieces() {
    const rows = await this.prisma.verification.groupBy({
      by: ['procedureId'],
      where: { revertedAt: null },
      _sum: { pieces: true },
    });
    return new Map(rows.map((r) => [r.procedureId, r._sum.pieces ?? 0]));
  }

  async listSince(from: Date): Promise<VerifiedMilling[]> {
    const [verifications, reprocesses] = await Promise.all([
      this.prisma.verification.findMany({
        where: { verifiedAt: { gte: from }, revertedAt: null },
      }),
      this.prisma.reprocess.findMany({
        where: { createdAt: { gte: from }, revertedAt: null },
      }),
    ]);
    return [
      ...verifications.map((v): VerifiedMilling => ({
        kind: 'VERIFICATION',
        id: v.id,
        at: v.verifiedAt,
        orderId: v.orderId,
        procedureId: v.procedureId,
        discId: v.discId,
        pieces: v.pieces,
        reason: null,
      })),
      ...reprocesses.map((r): VerifiedMilling => ({
        kind: 'REPROCESS',
        id: r.id,
        at: r.createdAt,
        orderId: r.orderId,
        procedureId: r.procedureId,
        discId: r.discId,
        pieces: r.pieces,
        reason: r.reason,
      })),
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
  }
}
