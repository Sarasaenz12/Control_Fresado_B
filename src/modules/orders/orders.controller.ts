import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../auth/index.js';
import { Roles } from '../../common/security/access-control.js';
import { OrderSyncService } from './application/order-sync.service.js';
import { OrdersService } from './application/orders.service.js';
import {
  changeAreaSchema,
  createOrderSchema,
  listOrdersQuerySchema,
  setAuthorizationSchema,
  setClientSchema,
  setDiscountSchema,
  setPriceSchema,
  setUnitsSchema,
  statusNoteSchema,
  type ChangeAreaDto,
  type CreateOrderDto,
  type ListOrdersQueryDto,
  type SetAuthorizationDto,
  type SetClientDto,
  type SetDiscountDto,
  type SetPriceDto,
  type SetUnitsDto,
  type StatusNoteDto,
} from './dto/orders.dto.js';

const idSchema = z.string().uuid();

/**
 * Órdenes de trabajo: Camila y Leidy. La autorización y el área las decide solo Camila. Edgar ve únicamente el tablero.
 */
@ApiTags('orders')
@Roles('ADMIN', 'RECEPTION')
@Controller('orders')
export class OrdersController {
  constructor(
    private readonly orders: OrdersService,
    private readonly sync: OrderSyncService,
  ) {}

  @Post('sync')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Sincroniza las órdenes nuevas desde el Sheet (idempotente: reintentar no duplica). Devuelve el resumen',
  })
  syncFromSheet() {
    return this.sync.sync();
  }

  @Get()
  @ApiOperation({
    summary:
      'Lista órdenes, las más recientes primero o, con sort=urgency, Prime primero y luego las más antiguas (filtros: área, prioridad, autorización, número, cliente, ficha del cliente, fechas de recepción; paginada)',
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

  @Put(':id/procedures/:procedureId/authorization')
  @Roles('ADMIN')
  @ApiOperation({
    summary:
      'Autoriza, deja pendiente de cotización o rechaza un procedimiento (solo Camila, con rastro de quién y cuándo)',
  })
  setAuthorization(
    @Param('id', { schema: idSchema }) id: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: setAuthorizationSchema }) body: SetAuthorizationDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.orders.setAuthorization(
      id,
      procedureId,
      body.authorization,
      req.user!.userId,
    );
  }

  @Put(':id/procedures/:procedureId/units')
  @ApiOperation({
    summary:
      'Corrige la cantidad que se cobra de un trabajo (no el precio), con rastro; null vuelve a la calculada',
  })
  setUnits(
    @Param('id', { schema: idSchema }) id: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: setUnitsSchema }) body: SetUnitsDto,
  ) {
    return this.orders.setUnits(id, procedureId, body.units);
  }

  @Put(':id/procedures/:procedureId/price')
  @ApiOperation({
    summary:
      'Pone el precio de un trabajo que no lo tiene, con rastro; el ya puesto no se cambia por aquí',
  })
  setMissingPrice(
    @Param('id', { schema: idSchema }) id: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: setPriceSchema }) body: SetPriceDto,
  ) {
    return this.orders.setMissingPrice(id, procedureId, body.unitPrice);
  }

  @Put(':id/discount')
  @Roles('ADMIN')
  @ApiOperation({
    summary:
      'Descuento puntual en pesos sobre el total, con motivo; solo Camila, con rastro',
  })
  setDiscount(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: setDiscountSchema }) body: SetDiscountDto,
  ) {
    return this.orders.setDiscount(id, body.amount, body.reason);
  }

  @Delete(':id/discount')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Quita el descuento de la orden; solo Camila' })
  removeDiscount(@Param('id', { schema: idSchema }) id: string) {
    return this.orders.removeDiscount(id);
  }

  @Put(':id/client')
  @ApiOperation({
    summary:
      'Une la orden con la ficha de un cliente, o la corrige; solo Camila, con rastro',
  })
  setClient(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: setClientSchema }) body: SetClientDto,
  ) {
    return this.orders.setClient(id, body.clientId);
  }

  @Put(':id/area')
  @Roles('ADMIN')
  @ApiOperation({
    summary:
      'Cambia el área de la orden (laboratorio ↔ clínica); solo Camila, con rastro de anterior, nueva, quién y cuándo',
  })
  changeArea(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: changeAreaSchema }) body: ChangeAreaDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.orders.changeArea(id, body.area, req.user!.userId);
  }

  @Put(':id/missing-info')
  @ApiOperation({
    summary:
      'Marca o actualiza qué le falta a la orden completa («Falta información»); solo avisa, no bloquea nada',
  })
  markMissingInfo(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: statusNoteSchema }) body: StatusNoteDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.orders.markMissingInfo(id, body.note, req.user!.userId);
  }

  @Delete(':id/missing-info')
  @ApiOperation({
    summary: 'Quita «Falta información» cuando llegó lo que faltaba',
  })
  clearMissingInfo(
    @Param('id', { schema: idSchema }) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.orders.clearMissingInfo(id, req.user!.userId);
  }

  // Cancelar no está aquí: la cancelación la inicia producción, que verifica antes que no haya nada entregado.

  @Post(':id/reopen')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reabre una orden cancelada, con motivo' })
  reopen(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: statusNoteSchema }) body: StatusNoteDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.orders.reopen(id, body.note, req.user!.userId);
  }
}
