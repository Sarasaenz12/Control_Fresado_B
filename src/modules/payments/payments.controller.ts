import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { BusinessRuleViolation } from '../../common/errors/domain-error.js';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import {
  listOrdersQuerySchema,
  type ListOrdersQueryDto,
} from '../orders/index.js';
import { PaymentsService } from './application/payments.service.js';
import { COLLECTIONS, type Collection } from './domain/collection.js';
import {
  recordPaymentSchema,
  voidPaymentSchema,
  type RecordPaymentDto,
  type VoidPaymentDto,
} from './dto/payments.dto.js';

const idSchema = z.string().uuid();
const collectionSchema = z.enum(COLLECTIONS);

interface MulterFile {
  originalname: string;
  buffer: Buffer;
}

/** Abonos y saldo de las órdenes: Camila y Leidy. El técnico no ve plata. */
@ApiTags('payments')
@Roles('ADMIN', 'RECEPTION')
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payments/counts')
  @ApiOperation({ summary: 'Cuántas órdenes hay en cada grupo de cobro' })
  counts() {
    return this.payments.counts();
  }

  @Get('payments/:group/orders')
  @ApiOperation({
    summary:
      'Órdenes por cobrar (`OWED`), por estado o por devolver (`REFUND`), con los filtros de GET /api/orders',
  })
  collection(
    @Param('group', { schema: collectionSchema }) group: Collection,
    @Query({ schema: listOrdersQuerySchema }) query: ListOrdersQueryDto,
  ) {
    return this.payments.collection(group, query);
  }

  @Get('orders/:orderId/payments')
  @ApiOperation({ summary: 'Abonos de una orden, también los anulados' })
  list(@Param('orderId', { schema: idSchema }) orderId: string) {
    return this.payments.list(orderId);
  }

  @Post('orders/:orderId/payments')
  @ApiOperation({ summary: 'Anota un abono; no puede pasar del saldo' })
  record(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Body({ schema: recordPaymentSchema }) body: RecordPaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.payments.record(orderId, body, req.user!.userId);
  }

  @Post('orders/:orderId/payments/:paymentId/void')
  @HttpCode(200)
  @ApiOperation({ summary: 'Anula un abono con motivo: queda a la vista' })
  void(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('paymentId', { schema: idSchema }) paymentId: string,
    @Body({ schema: voidPaymentSchema }) body: VoidPaymentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.payments.void(
      orderId,
      paymentId,
      body.reason,
      req.user!.userId,
    );
  }

  @Put('orders/:orderId/payments/:paymentId/receipt')
  @ApiOperation({
    summary: 'Sube o reemplaza el comprobante (PDF/PNG/JPEG), campo «file»',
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
  attachReceipt(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('paymentId', { schema: idSchema }) paymentId: string,
    @UploadedFile() file: MulterFile | undefined,
  ) {
    if (!file) {
      throw new BusinessRuleViolation(
        'Falta el archivo (campo «file»).',
        'ATTACHMENT_MISSING',
      );
    }
    return this.payments.attachReceipt(orderId, paymentId, {
      name: file.originalname,
      bytes: file.buffer,
    });
  }

  @Get('orders/:orderId/payments/:paymentId/receipt')
  @ApiOperation({ summary: 'Descarga el comprobante de un abono' })
  async downloadReceipt(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('paymentId', { schema: idSchema }) paymentId: string,
    @Res() res: Response,
  ) {
    const file = await this.payments.downloadReceipt(orderId, paymentId);
    res
      .setHeader('Content-Type', file.mimeType)
      .setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      )
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(file.bytes);
  }
}
