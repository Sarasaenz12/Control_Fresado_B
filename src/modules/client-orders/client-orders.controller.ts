import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { BusinessRuleViolation } from '../../common/errors/domain-error.js';
import { Public } from '../../common/security/access-control.js';
import { ClientAccountId, ClientOnly } from '../client-accounts/index.js';
import { ClientOrdersService } from './application/client-orders.service.js';
import { sendOrderSchema, type SendOrderDto } from './dto/client-orders.dto.js';

const idSchema = z.uuid();
/** El código QR es público: lo muestra también el correo, que no lleva sesión. */
export const TRANSFER_QR_PATH = 'portal/transfer-qr';

/** Pedidos de los clientes desde el catálogo. */
@ApiTags('portal')
@Controller('portal')
export class ClientOrdersController {
  constructor(private readonly orders: ClientOrdersService) {}

  @ClientOnly()
  @Get('me/contact')
  @ApiOperation({
    summary: 'Contacto de VANTIA y a dónde transferir',
  })
  contact() {
    return this.orders.contact();
  }

  @Public()
  @Get('transfer-qr')
  @ApiOperation({ summary: 'Código QR para transferir a VANTIA' })
  async transferQr(@Res() res: Response) {
    const { mimeType, bytes } = await this.orders.transferQr();
    res
      .setHeader('Content-Type', mimeType)
      .setHeader('X-Content-Type-Options', 'nosniff')
      // El catálogo y el correo viven en otra dirección y lo muestran con <img>.
      .setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      .send(bytes);
  }

  @ClientOnly()
  @Post('orders')
  @ApiOperation({
    summary:
      'Envía un pedido, que entra como orden. Repetir el mismo `requestKey` devuelve la misma orden',
  })
  send(
    @ClientAccountId() accountId: string,
    @Body({ schema: sendOrderSchema })
    { patientConsent: _, accepted: __, ...order }: SendOrderDto,
  ) {
    return this.orders.send(accountId, order);
  }

  @ClientOnly()
  @Post('orders/:orderId/files')
  @ApiOperation({
    summary: 'Sube un escaneo o una foto a un pedido propio, campo «file»',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  // Red de seguridad; el límite real (configurable) lo aplica Órdenes.
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 200 * 1024 * 1024, files: 1 },
    }),
  )
  addFile(
    @ClientAccountId() accountId: string,
    @Param('orderId', { schema: idSchema }) orderId: string,
    @UploadedFile() file: { originalname: string; buffer: Buffer } | undefined,
  ) {
    if (!file) {
      throw new BusinessRuleViolation(
        'Falta el archivo (campo «file»).',
        'ORDER_FILE_MISSING',
      );
    }
    return this.orders.addFile(accountId, orderId, {
      name: file.originalname,
      bytes: file.buffer,
    });
  }
}
