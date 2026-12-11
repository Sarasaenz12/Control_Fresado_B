import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { OrderRecord } from '../domain/order.js';
import {
  OrderRepository,
  type OrderFilter,
} from '../application/order-repository.js';

const withProcedures = {
  procedures: {
    select: { id: true, workType: true, pieces: true, authorization: true },
    orderBy: { id: 'asc' },
  },
} satisfies Prisma.OrderInclude;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof withProcedures }>;

const toRecord = (row: OrderRow): OrderRecord => ({
  id: row.id,
  number: row.number,
  client: row.client,
  area: row.area,
  priority: row.priority,
  paymentStatus: row.paymentStatus,
  receivedAt: row.receivedAt,
  procedures: row.procedures,
});

@Injectable()
export class PrismaOrderRepository extends OrderRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(filter: OrderFilter) {
    const where: Prisma.OrderWhereInput = {
      area: filter.area,
      priority: filter.priority,
      number: filter.number ? { contains: filter.number } : undefined,
      client: filter.client
        ? { contains: filter.client, mode: 'insensitive' }
        : undefined,
      procedures: filter.authorization
        ? { some: { authorization: filter.authorization } }
        : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.order.findMany({
        where,
        include: withProcedures,
        orderBy: [{ receivedAt: 'desc' }, { number: 'asc' }],
        take: filter.limit,
        skip: filter.offset,
      }),
      this.prisma.order.count({ where }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  async findById(id: string) {
    const row = await this.prisma.order.findUnique({
      where: { id },
      include: withProcedures,
    });
    return row ? toRecord(row) : null;
  }
}
