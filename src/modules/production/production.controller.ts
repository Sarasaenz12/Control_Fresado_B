import { Body, Controller, Get, Param, Put, Query, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { ProductionService } from './application/production.service.js';
import {
  historyQuerySchema,
  moveSchema,
  type HistoryQueryDto,
  type MoveDto,
} from './dto/production.dto.js';

const idSchema = z.string().uuid();

/** Tablero de producción: Camila y Edgar (Edgar solo ve esto). */
@ApiTags('production')
@Roles('ADMIN', 'TECHNICIAN')
@Controller('production')
export class ProductionController {
  constructor(private readonly production: ProductionService) {}

  @Get('board')
  @ApiOperation({
    summary:
      'Tablero: una tarjeta por procedimiento, agrupada por estado y ordenada por prioridad (Prime primero, luego la más antigua)',
  })
  board() {
    return this.production.board();
  }

  @Put('orders/:orderId/procedures/:procedureId/state')
  @ApiOperation({
    summary:
      'Mueve un procedimiento de estado. Edgar va y viene entre Recibida, En producción y Lista y entrega desde Lista; solo Camila reabre una Entregada, con motivo. Pendiente de cotización o rechazado no se mueven',
  })
  move(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: moveSchema }) body: MoveDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.production.move(
      orderId,
      procedureId,
      body.state,
      req.user!,
      body.reason,
    );
  }

  @Get('history')
  @Roles('ADMIN')
  @ApiOperation({
    summary:
      'Historial de un día (zona horaria del laboratorio) y, si se pide, de un usuario. Solo Camila: Edgar solo ve el tablero',
  })
  history(@Query({ schema: historyQuerySchema }) query: HistoryQueryDto) {
    return this.production.history(query.date, query.userId);
  }
}
