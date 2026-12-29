import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { BusinessRuleViolation } from '../../common/errors/domain-error.js';
import { sendPdf } from '../billing/index.js';
import { ClientAccountId, ClientOnly } from '../client-accounts/index.js';
import { MyOrdersService } from './application/my-orders.service.js';
import {
  answerMyQuoteSchema,
  myOrdersQuerySchema,
  type AnswerMyQuoteDto,
  type MyOrdersQuery,
} from './dto/my-orders.dto.js';

const idSchema = z.uuid();

/** «Mis pedidos» y «Mis pagos» del catálogo: cada cliente ve solo lo suyo. */
@ApiTags('portal')
@ClientOnly()
@Controller('portal/me')
export class MyOrdersController {
  constructor(private readonly orders: MyOrdersService) {}

  @Get('payments')
  @ApiOperation({
    summary:
      '«Mis pagos»: los anotados, los comprobantes en revisión y lo que debe',
  })
  listPayments(@ClientAccountId() accountId: string) {
    return this.orders.listPayments(accountId);
  }

  @Get('orders')
  @ApiOperation({ summary: 'Pedidos del cliente, los más recientes primero' })
  list(
    @ClientAccountId() accountId: string,
    @Query({ schema: myOrdersQuerySchema }) page: MyOrdersQuery,
  ) {
    return this.orders.list(accountId, page);
  }

  @Get('orders/:orderId')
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

  @Get('orders/:orderId/invoice')
  @ApiOperation({ summary: 'PDF de la última factura de un pedido propio' })
  async invoice(
    @ClientAccountId() accountId: string,
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Res() res: Response,
  ) {
    sendPdf(res, await this.orders.invoice(accountId, orderId));
  }

  @Post('orders/:orderId/receipts')
  @ApiOperation({
    summary:
      'Sube el comprobante de un pago (PDF/PNG/JPEG), campo «file»; VANTIA lo revisa y anota el abono',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  // Red de seguridad; el límite real (configurable) lo aplica el servicio.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 50 * 1024 * 1024, files: 1 },
    }),
  )
  sendReceipt(
    @ClientAccountId() accountId: string,
    @Param('orderId', { schema: idSchema }) orderId: string,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
  ) {
    if (!file) {
      throw new BusinessRuleViolation(
        'Falta el archivo (campo «file»).',
        'ATTACHMENT_MISSING',
      );
    }
    return this.orders.sendReceipt(accountId, orderId, {
      name: file.originalname,
      bytes: file.buffer,
    });
  }

  @Post('orders/:orderId/works/:workId/quote')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Acepta o no la cotización de un trabajo, por el valor que vio',
  })
  answerQuote(
    @ClientAccountId() accountId: string,
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('workId', { schema: idSchema }) workId: string,
    @Body({ schema: answerMyQuoteSchema }) body: AnswerMyQuoteDto,
  ) {
    return this.orders.answerQuote(accountId, orderId, workId, body);
  }
}
