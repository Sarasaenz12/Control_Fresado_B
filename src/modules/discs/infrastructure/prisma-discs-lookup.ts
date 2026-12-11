import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { DiscsLookup } from '../application/discs-lookup.js';

@Injectable()
export class PrismaDiscsLookup extends DiscsLookup {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findSummary(id: string) {
    const disc = await this.prisma.disc.findUnique({
      where: { id },
      select: {
        id: true,
        series: true,
        sequence: true,
        _count: { select: { uses: true } },
      },
    });
    return disc
      ? {
          id: disc.id,
          series: disc.series,
          sequence: disc.sequence,
          everDelivered: disc._count.uses > 0,
        }
      : null;
  }
}
