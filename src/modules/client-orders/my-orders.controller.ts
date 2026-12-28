import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { sendPdf } from '../billing/index.js';
import { ClientAccountId, ClientOnly } from '../client-accounts/index.js';
import { MyOrdersService } from './application/my-orders.service.js';
import {
  myOrdersQuerySchema,
  type MyOrdersQuery,
} from './dto/my-orders.dto.js';

const idSchema = z.uuid();

/** «Mis pedidos» del catálogo: cada cliente ve solo lo suyo. */
@ApiTags('portal')
@ClientOnly()
@Controller('portal/me/orders')
export class MyOrdersController {
  constructor(private readonly orders: MyOrdersService) {}

  @Get()
  @ApiOperation({ summary: 'Pedidos del cliente, los más recientes primero' })
  list(
    @ClientAccountId() accountId: string,
    @Query({ schema: myOrdersQuerySchema }) page: MyOrdersQuery,
  ) {
    return this.orders.list(accountId, page);
  }

  @Get(':orderId')
  @ApiOperation({
    summary:
      'Un pedido propio: avance de cada trabajo, pagos, archivos y factura',
  })
  get(
    @ClientAccountId() accountId: string,
    @Param('orderId', { schema: idSchema }) orderId: string,
  ) {
    return this.orders.get(accountId, orderId);
  }

  @Get(':orderId/invoice')
  @ApiOperation({ summary: 'PDF de la última factura de un pedido propio' })
  async invoice(
    @ClientAccountId() accountId: string,
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.orders.invoice(accountId, orderId));
  }
}
