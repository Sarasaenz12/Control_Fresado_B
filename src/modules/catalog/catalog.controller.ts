import { Controller, Get, Param, Res } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { z } from 'zod';
import { Public } from '../../common/security/access-control.js';
import { ClientAccountId, ClientOnly } from '../client-accounts/index.js';
import { CatalogService } from './application/catalog.service.js';

const idSchema = z.uuid();
/** Una foto cambiada por Camila se ve en minutos; mientras tanto no se vuelve a pedir. */
const PHOTO_MAX_AGE_SECONDS = 300;

/** Productos del catálogo de los clientes. Los precios solo salen por la ruta que exige su sesión. */
@ApiTags('portal')
@Controller('portal')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Public()
  @Get('products')
  @ApiOperation({ summary: 'Productos sin precio, para quien no ha entrado' })
  forVisitor() {
    return this.catalog.forVisitor();
  }

  @ClientOnly()
  @Get('me/products')
  @ApiOperation({ summary: 'Productos con los precios del cliente que entró' })
  forClient(@ClientAccountId() accountId: string) {
    return this.catalog.forClient(accountId);
  }

  @Public()
  @Get('products/:id/photo')
  @ApiOperation({ summary: 'Foto de un producto del catálogo' })
  async photo(
    @Param('id', { schema: idSchema }) id: string,
    @Res() res: Response,
  ) {
    const { mimeType, bytes } = await this.catalog.photo(id);
    res
      .setHeader('Content-Type', mimeType)
      .setHeader('X-Content-Type-Options', 'nosniff')
      .setHeader('Cache-Control', `public, max-age=${PHOTO_MAX_AGE_SECONDS}`)
      // El catálogo vive en otra dirección que el servidor y la muestra con <img>.
      .setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      .send(bytes);
  }
}
