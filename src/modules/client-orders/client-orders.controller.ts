import {
  Body,
  Controller,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { BusinessRuleViolation } from '../../common/errors/domain-error.js';
import { ClientAccountId, ClientOnly } from '../client-accounts/index.js';
import { ClientOrdersService } from './application/client-orders.service.js';
import { sendOrderSchema, type SendOrderDto } from './dto/client-orders.dto.js';

const idSchema = z.uuid();

/** Pedidos de los clientes desde el catálogo. */
@ApiTags('portal')
@ClientOnly()
@Controller('portal/orders')
export class ClientOrdersController {
  constructor(private readonly orders: ClientOrdersService) {}

  @Post()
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

  @Post(':orderId/files')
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
