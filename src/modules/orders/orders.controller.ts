import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import { OrdersService } from './application/orders.service.js';
import {
  createOrderSchema,
  listOrdersQuerySchema,
  type CreateOrderDto,
  type ListOrdersQueryDto,
} from './dto/orders.dto.js';

const idSchema = z.string().uuid();

/** Órdenes de trabajo. Solo Camila: Edgar ve únicamente el tablero de producción. */
@ApiTags('orders')
@Roles('ADMIN')
@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lista órdenes, las más recientes primero (filtros: área, prioridad, autorización, número, cliente; paginada)',
  })
  list(@Query({ schema: listOrdersQuerySchema }) query: ListOrdersQueryDto) {
    return this.orders.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Una orden con sus procedimientos' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.orders.get(id);
  }

  @Post()
  @ApiOperation({
    summary:
      'Crea una orden a mano (el área es obligatoria; los procedimientos nacen autorizados)',
  })
  create(@Body({ schema: createOrderSchema }) body: CreateOrderDto) {
    return this.orders.create(body);
  }
}
