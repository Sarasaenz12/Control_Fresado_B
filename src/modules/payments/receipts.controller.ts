import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { ClientReceiptsService } from './application/client-receipts.service.js';
import {
  reviewReasonSchema,
  type ReviewReasonDto,
} from './dto/payments.dto.js';
import { sendReceipt } from './send-receipt.js';

const idSchema = z.uuid();

/** Comprobantes que subió el cliente desde el catálogo: los revisan Camila y Leidy. */
@ApiTags('payments')
@Roles('ADMIN', 'RECEPTION')
@Controller('orders/:orderId/client-receipts')
export class ReceiptsController {
  constructor(private readonly receipts: ClientReceiptsService) {}

  @Get()
  @ApiOperation({
    summary: 'Comprobantes que subió el cliente, también los ya revisados',
  })
  list(@Param('orderId', { schema: idSchema }) orderId: string) {
    return this.receipts.list(orderId);
  }

  @Get(':receiptId/file')
  @ApiOperation({ summary: 'Archivo de un comprobante en espera o rechazado' })
  async download(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('receiptId', { schema: idSchema }) receiptId: string,
    @Res() res: Response,
  ) {
    sendReceipt(res, await this.receipts.download(orderId, receiptId));
  }

  @Post(':receiptId/reject')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'No sirve, con el motivo que lee el cliente. Si sirve, se anota su abono',
  })
  reject(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('receiptId', { schema: idSchema }) receiptId: string,
    @Body({ schema: reviewReasonSchema }) { reason }: ReviewReasonDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.receipts.reject(orderId, receiptId, reason, req.user!.userId);
  }
}
