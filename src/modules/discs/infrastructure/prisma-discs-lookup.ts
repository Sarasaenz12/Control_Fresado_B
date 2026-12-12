import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { formatDiscNumber } from '../domain/disc-number.js';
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

  async findMaterial(id: string) {
    const disc = await this.prisma.disc.findUnique({
      where: { id },
      select: {
        reference: { select: { material: { select: { name: true } } } },
      },
    });
    return disc?.reference.material.name ?? null;
  }

  async findExportInfo(id: string) {
    const disc = await this.prisma.disc.findUnique({
      where: { id },
      select: {
        series: true,
        sequence: true,
        reference: {
          select: {
            height: true,
            brand: { select: { name: true } },
            discType: { select: { name: true } },
          },
        },
      },
    });
    return disc
      ? {
          number:
            disc.series && disc.sequence
              ? formatDiscNumber(disc.series, disc.sequence)
              : null,
          brand: disc.reference.brand.name,
          discType: disc.reference.discType.name,
          height: disc.reference.height,
        }
      : null;
  }
}
