import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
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
import { OrderRequestService } from './application/order-request.service.js';
import {
  removeFileSchema,
  saveRequestSchema,
  type RemoveFileDto,
  type SaveRequestDto,
} from './dto/order-request.dto.js';

const idSchema = z.string().uuid();

interface MulterFile {
  originalname: string;
  buffer: Buffer;
}

/** Lo que pide el cliente además de los trabajos. El técnico solo llega a `brief` y a los archivos de sus órdenes. */
@ApiTags('orders')
@Roles('ADMIN', 'RECEPTION')
@Controller('orders/:orderId')
export class OrderRequestController {
  constructor(private readonly requests: OrderRequestService) {}

  @Get('request')
  @ApiOperation({
    summary: 'Observaciones, medio de pago elegido y datos del paciente',
  })
  get(@Param('orderId', { schema: idSchema }) orderId: string) {
    return this.requests.get(orderId);
  }

  @Put('request')
  @ApiOperation({
    summary:
      'Guarda observaciones, medio de pago y paciente; escribir un paciente exige declarar su autorización',
  })
  save(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Body({ schema: saveRequestSchema }) body: SaveRequestDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.requests.save(orderId, body, req.user!.userId);
  }

  @Get('brief')
  @Roles('ADMIN', 'RECEPTION', 'TECHNICIAN')
  @ApiOperation({
    summary:
      'Observaciones y archivos. El técnico solo los de sus órdenes, sin el nombre original del archivo',
  })
  brief(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.requests.brief(orderId, req.user!);
  }

  @Post('files')
  @ApiOperation({
    summary:
      'Sube un archivo del cliente (STL, PLY, OBJ, ZIP, PDF o foto), campo «file»',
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
      limits: { fileSize: 200 * 1024 * 1024, files: 1 },
    }),
  )
  addFile(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @UploadedFile() file: MulterFile | undefined,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BusinessRuleViolation(
        'Falta el archivo (campo «file»).',
        'ORDER_FILE_MISSING',
      );
    }
    return this.requests.addFile(
      orderId,
      { name: file.originalname, bytes: file.buffer },
      req.user!.userId,
    );
  }

  @Post('files/:fileId/remove')
  @HttpCode(204)
  @ApiOperation({
    summary:
      'Quita un archivo con motivo: se borra de verdad y queda el rastro',
  })
  removeFile(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('fileId', { schema: idSchema }) fileId: string,
    @Body({ schema: removeFileSchema }) body: RemoveFileDto,
  ) {
    return this.requests.removeFile(orderId, fileId, body.reason);
  }

  @Get('files/:fileId/file')
  @Roles('ADMIN', 'RECEPTION', 'TECHNICIAN')
  @ApiOperation({ summary: 'Descarga un archivo guardado en Vantia' })
  async download(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('fileId', { schema: idSchema }) fileId: string,
    @Req() req: AuthenticatedRequest,
    @Res() res: Response,
  ) {
    const file = await this.requests.download(orderId, fileId, req.user!);
    // Siempre como descarga y sin decir el tipo: el navegador nunca lo abre como página.
    res
      .setHeader('Content-Type', 'application/octet-stream')
      .setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      )
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(file.bytes);
  }
}
