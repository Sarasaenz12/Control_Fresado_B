import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { CatalogsService } from './application/catalogs.service.js';
import {
  createItemSchema,
  idSchema,
  KIND_BY_SEGMENT,
  kindSegmentSchema,
  listQuerySchema,
  updateItemSchema,
  type CreateItemDto,
  type ListQueryDto,
  type UpdateItemDto,
} from './dto/catalogs.dto.js';

type Segment = keyof typeof KIND_BY_SEGMENT;

/** Configuración de listas (material, marca, tipo de disco, color, proveedor). Solo Camila; no hay DELETE: se desactiva. */
@ApiTags('inventory')
@Roles('ADMIN')
@Controller('inventory/catalogs')
export class CatalogsController {
  constructor(private readonly catalogs: CatalogsService) {}

  // Leidy elige el color de una orden de esta lista.
  @Get(':kind')
  @Roles('ADMIN', 'RECEPTION')
  @ApiOperation({
    summary:
      'Lista un catálogo (materials, brands, disc-types, colors, suppliers)',
  })
  list(
    @Param('kind', { schema: kindSegmentSchema }) kind: Segment,
    @Query({ schema: listQuerySchema }) query: ListQueryDto,
  ) {
    return this.catalogs.list(KIND_BY_SEGMENT[kind], {
      q: query.q,
      includeInactive: query.includeInactive === 'true',
    });
  }

  @Post(':kind')
  @ApiOperation({ summary: 'Agrega un elemento al catálogo' })
  create(
    @Param('kind', { schema: kindSegmentSchema }) kind: Segment,
    @Body({ schema: createItemSchema }) body: CreateItemDto,
  ) {
    return this.catalogs.create(KIND_BY_SEGMENT[kind], body.name);
  }

  @Patch(':kind/:id')
  @ApiOperation({ summary: 'Renombra o activa/desactiva un elemento' })
  update(
    @Param('kind', { schema: kindSegmentSchema }) kind: Segment,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateItemSchema }) body: UpdateItemDto,
  ) {
    return this.catalogs.update(KIND_BY_SEGMENT[kind], id, body);
  }
}
