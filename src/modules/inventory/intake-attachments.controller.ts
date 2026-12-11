import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Put,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { BusinessRuleViolation } from '../../common/errors/domain-error.js';
import { Roles } from '../../common/security/access-control.js';
import { IntakeAttachmentsService } from './application/intake-attachments.service.js';
import { idSchema } from './dto/catalogs.dto.js';

interface MulterFile {
  originalname: string;
  buffer: Buffer;
}

/**
 * Documento de factura de un ingreso. Solo Camila, también para descargar.
 * Multer deja pasar hasta 50 MB como red de seguridad; el límite real (configurable) lo aplica el servicio.
 */
@ApiTags('inventory')
@Roles('ADMIN')
@Controller('inventory/intakes/:id/attachment')
export class IntakeAttachmentsController {
  constructor(private readonly attachments: IntakeAttachmentsService) {}

  @Put()
  @ApiOperation({
    summary: 'Sube o reemplaza el documento (PDF/PNG/JPEG), campo «file»',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 50 * 1024 * 1024, files: 1 },
    }),
  )
  attach(
    @Param('id', { schema: idSchema }) id: string,
    @UploadedFile() file: MulterFile | undefined,
  ) {
    if (!file) {
      throw new BusinessRuleViolation(
        'Falta el archivo (campo «file»).',
        'ATTACHMENT_MISSING',
      );
    }
    return this.attachments.attach(id, {
      name: file.originalname,
      bytes: file.buffer,
    });
  }

  @Get()
  @ApiOperation({ summary: 'Descarga el documento del ingreso' })
  async download(
    @Param('id', { schema: idSchema }) id: string,
    @Res() res: Response,
  ) {
    const file = await this.attachments.download(id);
    res
      .setHeader('Content-Type', file.mimeType)
      .setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      )
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(file.bytes);
  }

  @Delete()
  @HttpCode(204)
  @ApiOperation({ summary: 'Quita el documento (el ingreso se conserva)' })
  async remove(@Param('id', { schema: idSchema }) id: string) {
    await this.attachments.remove(id);
  }
}
