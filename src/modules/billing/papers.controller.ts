import { Controller, Get, Param, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { PapersService, type PaperFile } from './application/papers.service.js';

const idSchema = z.string().uuid();

const sendPdf = (res: Response, file: PaperFile) =>
  res
    .setHeader('Content-Type', 'application/pdf')
    .setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    )
    .setHeader('X-Content-Type-Options', 'nosniff')
    .send(file.bytes);

/** Los tres papeles de una orden. Los sacan Camila y Leidy; al técnico se los entregan impresos. */
@ApiTags('order-papers')
@Roles('ADMIN', 'RECEPTION')
@Controller('orders/:orderId')
export class PapersController {
  constructor(private readonly papers: PapersService) {}

  @Get('invoices')
  @ApiOperation({ summary: 'Facturas que se han sacado de la orden' })
  list(@Param('orderId', { schema: idSchema }) orderId: string) {
    return this.papers.listInvoices(orderId);
  }

  @Post('invoices')
  @ApiOperation({ summary: 'Saca una factura y la guarda tal como salió' })
  issue(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.papers.issueInvoice(orderId, req.user!.userId);
  }

  @Get('invoices/:invoiceId/file')
  @ApiOperation({ summary: 'PDF de una factura, en hoja carta' })
  async invoice(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('invoiceId', { schema: idSchema }) invoiceId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.papers.invoiceFile(orderId, invoiceId));
  }

  @Get('price-ticket')
  @ApiOperation({ summary: 'Ticket de 80 mm con precios, para el laboratorio' })
  async priceTicket(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.papers.priceTicket(orderId));
  }

  @Get('work-order')
  @ApiOperation({
    summary: 'Orden de trabajo de 80 mm, sin precios ni nombre del cliente',
  })
  async workOrder(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.papers.workOrder(orderId));
  }
}
