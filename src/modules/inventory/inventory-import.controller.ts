import {
  Body,
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { BusinessRuleViolation } from '../../common/errors/domain-error.js';
import { Roles } from '../../common/security/access-control.js';
import { InventoryImportService } from './application/inventory-import.service.js';
import {
  applyImportSchema,
  previewImportSchema,
  type ApplyImportDto,
  type PreviewImportDto,
} from './dto/inventory-import.dto.js';

interface MulterFile {
  buffer: Buffer;
}

const MAX_MULTER_BYTES = 50 * 1024 * 1024; // red de seguridad; el límite real (configurable) lo aplica el servicio

const needFile = (file: MulterFile | undefined) => {
  if (!file)
    throw new BusinessRuleViolation(
      'Falta el archivo (campo «file»).',
      'IMPORT_FILE_MISSING',
    );
  return file.buffer;
};

/** Importación inicial desde el Excel de Camila: primero vista previa (no escribe), luego aplicar con confirmación. */
@ApiTags('inventory')
@Roles('ADMIN')
@Controller('inventory/import')
export class InventoryImportController {
  constructor(private readonly imports: InventoryImportService) {}

  @Post('preview')
  @ApiOperation({
    summary:
      'Vista previa de la importación: qué se crearía y qué queda en revisión. No escribe nada',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_MULTER_BYTES, files: 1 },
    }),
  )
  preview(
    @UploadedFile() file: MulterFile | undefined,
    @Body({ schema: previewImportSchema }) body: PreviewImportDto,
  ) {
    return this.imports.preview(needFile(file), body);
  }

  @Post('apply')
  @ApiOperation({
    summary:
      'Aplica la importación (exige confirm=true). Reimportar el mismo archivo no duplica',
  })
  @ApiConsumes('multipart/form-data')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_MULTER_BYTES, files: 1 },
    }),
  )
  apply(
    @UploadedFile() file: MulterFile | undefined,
    @Body({ schema: applyImportSchema }) body: ApplyImportDto,
  ) {
    return this.imports.apply(needFile(file), body);
  }
}
