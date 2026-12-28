import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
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
import { ProductsService } from './application/products.service.js';
import {
  AUDIENCE_BY_SEGMENT,
  audienceSegmentSchema,
  createProductSchema,
  idSchema,
  updateProductSchema,
  versionSchema,
  type CreateProductDto,
  type UpdateProductDto,
  type VersionDto,
} from './dto/products.dto.js';

/**
 * Catálogo de productos y precios. Solo Camila: Edgar no ve precios. No hay DELETE de productos: una versión se apaga.
 * El historial de precios se lee en la bitácora (`/api/audit?entity=Product&entityId=…&action=PRODUCT_PRICE_CHANGED`).
 */
@ApiTags('products')
@Roles('ADMIN')
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  // Leidy ve los precios al crear una orden, pero no los cambia.
  @Get()
  @Roles('ADMIN', 'RECEPTION')
  @ApiOperation({ summary: 'Lista el catálogo completo, por categoría' })
  list() {
    return this.products.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta un producto con sus versiones' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.products.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un producto con una o más versiones' })
  create(@Body({ schema: createProductSchema }) body: CreateProductDto) {
    return this.products.create(body);
  }

  @Patch(':id')
  @ApiOperation({
    summary:
      'Cambia la categoría, las preguntas del pedido, el material o el nivel estético (estrellas)',
  })
  update(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateProductSchema }) body: UpdateProductDto,
  ) {
    return this.products.update(id, body);
  }

  @Put(':id/versions/:audience')
  @ApiOperation({
    summary:
      'Guarda la versión de un público (doctor, dental-technician, public): textos, precio y si se ofrece',
  })
  saveVersion(
    @Param('id', { schema: idSchema }) id: string,
    @Param('audience', { schema: audienceSegmentSchema })
    audience: keyof typeof AUDIENCE_BY_SEGMENT,
    @Body({ schema: versionSchema }) body: VersionDto,
  ) {
    return this.products.saveVersion(id, AUDIENCE_BY_SEGMENT[audience], body);
  }

  @Put(':id/photo')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Sube o reemplaza la foto (PNG/JPEG), campo «file»',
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
      // Red de seguridad; el límite real (configurable) lo aplica el servicio.
      limits: { fileSize: 50 * 1024 * 1024, files: 1 },
    }),
  )
  async setPhoto(
    @Param('id', { schema: idSchema }) id: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ) {
    if (!file) {
      throw new BusinessRuleViolation(
        'Falta la foto (campo «file»).',
        'PHOTO_MISSING',
      );
    }
    await this.products.setPhoto(id, file.buffer);
  }

  @Get(':id/photo')
  @ApiOperation({ summary: 'Devuelve la foto del producto' })
  async photo(
    @Param('id', { schema: idSchema }) id: string,
    @Res() res: Response,
  ) {
    const { mimeType, bytes } = await this.products.photo(id);
    res
      .setHeader('Content-Type', mimeType)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .send(bytes);
  }

  @Delete(':id/photo')
  @HttpCode(204)
  @ApiOperation({ summary: 'Quita la foto (el producto se conserva)' })
  async removePhoto(@Param('id', { schema: idSchema }) id: string) {
    await this.products.removePhoto(id);
  }
}
