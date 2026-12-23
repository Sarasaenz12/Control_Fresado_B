import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import {
  listOrdersQuerySchema,
  type ListOrdersQueryDto,
} from '../orders/index.js';
import { OrderTrackingService } from './application/order-tracking.service.js';
import { OPEN_STAGES, type OpenStage } from './domain/stage.js';

const idSchema = z.string().uuid();
const stageSchema = z.enum(OPEN_STAGES);

/** En qué etapa va cada orden. Camila y Leidy: Edgar ve únicamente el tablero. */
@ApiTags('orders')
@Roles('ADMIN', 'RECEPTION')
@Controller('order-stages')
export class OrderTrackingController {
  constructor(private readonly tracking: OrderTrackingService) {}

  @Get()
  @ApiOperation({ summary: 'Cuántas órdenes hay pendientes y por revisar' })
  counts() {
    return this.tracking.counts();
  }

  @Get(':stage/orders')
  @ApiOperation({
    summary:
      'Órdenes de una etapa (`PENDING` o `REVIEW`), con los filtros y la paginación de GET /api/orders',
  })
  list(
    @Param('stage', { schema: stageSchema }) stage: OpenStage,
    @Query({ schema: listOrdersQuerySchema }) query: ListOrdersQueryDto,
  ) {
    return this.tracking.list(stage, query);
  }

  @Get('orders/:id')
  @ApiOperation({
    summary: 'Etapa de una orden, y qué trabajos se entregaron y tienen disco',
  })
  of(@Param('id', { schema: idSchema }) id: string) {
    return this.tracking.of(id);
  }
}
