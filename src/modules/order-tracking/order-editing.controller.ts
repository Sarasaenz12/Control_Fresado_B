import { Body, Controller, Delete, Param, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import { workSchema, type WorkDto } from '../orders/index.js';
import { OrderEditingService } from './application/order-editing.service.js';

const idSchema = z.string().uuid();

/** Cambiar los trabajos de una orden ya creada: Camila y Leidy. */
@ApiTags('orders')
@Roles('ADMIN', 'RECEPTION')
@Controller('orders/:orderId/procedures')
export class OrderEditingController {
  constructor(private readonly editing: OrderEditingService) {}

  @Post()
  @ApiOperation({ summary: 'Agrega un trabajo a la orden' })
  add(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Body({ schema: workSchema }) body: WorkDto,
  ) {
    return this.editing.add(orderId, body);
  }

  @Put(':procedureId')
  @ApiOperation({
    summary:
      'Cambia un trabajo que todavía no está listo; si ya se está haciendo, al técnico le sale marcado',
  })
  edit(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: workSchema }) body: WorkDto,
  ) {
    return this.editing.edit(orderId, procedureId, body);
  }

  @Delete(':procedureId')
  @ApiOperation({
    summary:
      'Quita un trabajo que no está listo ni tiene disco; no se puede quitar el único de la orden',
  })
  remove(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
  ) {
    return this.editing.remove(orderId, procedureId);
  }
}
