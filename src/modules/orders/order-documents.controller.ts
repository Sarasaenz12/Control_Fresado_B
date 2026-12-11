import {
  Body,
  Controller,
  Get,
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
import { OrderDocumentsService } from './application/order-documents.service.js';
import {
  assignDocumentSchema,
  uploadDocumentSchema,
  type AssignDocumentDto,
} from './dto/order-documents.dto.js';

const idSchema = z.string().uuid();

interface MulterFile {
  originalname: string;
  buffer: Buffer;
}

/**
 * PDF de la orden de trabajo y del ticket de precios. Solo Camila, también para descargar.
 * Multer deja pasar hasta 50 MB como red de seguridad; el límite real (configurable) lo aplica el servicio.
 */
@ApiTags('orders')
@Roles('ADMIN')
@Controller()
export class OrderDocumentsController {
  constructor(private readonly documents: OrderDocumentsService) {}

  @Post('order-documents')
  @ApiOperation({
    summary:
      'Sube un PDF (campo «file») y su clase (campo «kind»): se asocia por el número del nombre o queda pendiente de revisión',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
        kind: { type: 'string', enum: ['WORK_ORDER', 'PRICE_TICKET'] },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 50 * 1024 * 1024, files: 1 },
    }),
  )
  upload(
    @UploadedFile() file: MulterFile | undefined,
    @Body() body: unknown,
    @Req() req: AuthenticatedRequest,
  ) {
    if (!file) {
      throw new BusinessRuleViolation(
        'Falta el archivo (campo «file»).',
        'DOCUMENT_MISSING',
      );
    }
    const parsed = uploadDocumentSchema.safeParse(body);
    if (!parsed.success) {
      throw new BusinessRuleViolation(
        'Indica la clase del PDF: WORK_ORDER o PRICE_TICKET (campo «kind»).',
        'DOCUMENT_KIND_INVALID',
      );
    }
    return this.documents.upload(
      { name: file.originalname, bytes: file.buffer },
      parsed.data.kind,
      req.user!.userId,
    );
  }

  @Get('order-documents/pending')
  @ApiOperation({ summary: 'Cola de revisión: PDF sin asociar, con el motivo' })
  pending() {
    return this.documents.pending();
  }

  @Put('order-documents/:id/order')
  @ApiOperation({
    summary: 'Asocia un PDF pendiente a la orden con ese número',
  })
  assign(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: assignDocumentSchema }) body: AssignDocumentDto,
  ) {
    return this.documents.assign(id, body.number);
  }

  @Get('order-documents/:id/file')
  @ApiOperation({ summary: 'Descarga el PDF' })
  async download(
    @Param('id', { schema: idSchema }) id: string,
    @Res() res: Response,
  ) {
    const file = await this.documents.download(id);
    res
      .setHeader('Content-Type', 'application/pdf')
      .setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      )
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(file.bytes);
  }

  @Get('orders/:id/documents')
  @ApiOperation({
    summary: 'PDF asociados a la orden (orden de trabajo y ticket de precios)',
  })
  forOrder(@Param('id', { schema: idSchema }) id: string) {
    return this.documents.forOrder(id);
  }
}
