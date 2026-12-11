import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import {
  ReprocessRepository,
  type NewReprocess,
} from '../application/reprocess-repository.js';

@Injectable()
export class PrismaReprocessRepository extends ReprocessRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  create(input: NewReprocess) {
    return this.prisma.reprocess.create({ data: input });
  }

  listByOrder(orderId: string) {
    return this.prisma.reprocess.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
  }
}
