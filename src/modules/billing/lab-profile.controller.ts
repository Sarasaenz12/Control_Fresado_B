import {
  applyDecorators,
  Body,
  Controller,
  Get,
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
import { LabProfileService } from './application/lab-profile.service.js';
import { labProfileSchema, type LabProfileDto } from './dto/billing.dto.js';

/** Red de seguridad; el límite real (configurable) lo aplica el servicio. */
const MAX_REQUEST_BYTES = 50 * 1024 * 1024;

/** Recibe una imagen en el campo «file». */
const ImageUpload = () =>
  applyDecorators(
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        properties: { file: { type: 'string', format: 'binary' } },
      },
    }),
    UseInterceptors(
      FileInterceptor('file', {
        limits: { fileSize: MAX_REQUEST_BYTES, files: 1 },
      }),
    ),
  );

function bytesOf(file: { buffer: Buffer } | undefined): Buffer {
  if (!file) {
    throw new BusinessRuleViolation(
      'Falta el archivo (campo «file»).',
      'ATTACHMENT_MISSING',
    );
  }
  return file.buffer;
}

/** Datos de VANTIA para los papeles y para transferir: solo Camila. */
@ApiTags('lab-profile')
@Roles('ADMIN')
@Controller('lab-profile')
export class LabProfileController {
  constructor(private readonly lab: LabProfileService) {}

  @Get()
  @ApiOperation({ summary: 'Nombre, contacto y nota de los papeles' })
  get() {
    return this.lab.get();
  }

  @Put()
  @ApiOperation({ summary: 'Cambia los datos; valen para los papeles nuevos' })
  save(@Body({ schema: labProfileSchema }) body: LabProfileDto) {
    return this.lab.save(body);
  }

  @Get('transfer-qr')
  @ApiOperation({ summary: 'Descarga el código QR para transferir' })
  async transferQr(@Res() res: Response) {
    const { bytes, mimeType } = await this.lab.image('transferQr');
    res
      .setHeader('Content-Type', mimeType)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(bytes);
  }

  @Put('transfer-qr')
  @ApiOperation({
    summary: 'Sube o reemplaza el código QR (PNG/JPEG), campo «file»',
  })
  @ImageUpload()
  setTransferQr(@UploadedFile() file: { buffer: Buffer } | undefined) {
    return this.lab.setImage('transferQr', bytesOf(file));
  }

  @Get('logo')
  @ApiOperation({ summary: 'Descarga el logo' })
  async logo(@Res() res: Response) {
    const { bytes, mimeType } = await this.lab.image('logo');
    res
      .setHeader('Content-Type', mimeType)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(bytes);
  }

  @Put('logo')
  @ApiOperation({
    summary: 'Sube o reemplaza el logo (PNG/JPEG), campo «file»',
  })
  @ImageUpload()
  setLogo(@UploadedFile() file: { buffer: Buffer } | undefined) {
    return this.lab.setImage('logo', bytesOf(file));
  }
}
