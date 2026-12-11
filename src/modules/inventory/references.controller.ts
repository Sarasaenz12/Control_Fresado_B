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
import { ReferencesService } from './application/references.service.js';
import {
  createReferenceSchema,
  listReferencesQuerySchema,
  updateReferenceSchema,
  type CreateReferenceDto,
  type ListReferencesQueryDto,
  type UpdateReferenceDto,
} from './dto/references.dto.js';
import { idSchema } from './dto/catalogs.dto.js';

/** Catálogo de referencias de disco. Solo Camila; no hay DELETE: se desactiva. */
@ApiTags('inventory')
@Roles('ADMIN')
@Controller('inventory/references')
export class ReferencesController {
  constructor(private readonly references: ReferencesService) {}

  @Get()
  @ApiOperation({
    summary:
      'Lista las referencias (filtros por material, marca, tipo y color)',
  })
  list(
    @Query({ schema: listReferencesQuerySchema }) query: ListReferencesQueryDto,
  ) {
    const { includeInactive, ...ids } = query;
    return this.references.list({
      ...ids,
      includeInactive: includeInactive === 'true',
    });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta una referencia' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.references.get(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Crea una referencia (la combinación debe ser única)',
  })
  create(@Body({ schema: createReferenceSchema }) body: CreateReferenceDto) {
    return this.references.create(body);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edita stock mínimo y código, o desactiva la referencia',
  })
  update(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateReferenceSchema }) body: UpdateReferenceDto,
  ) {
    return this.references.update(id, body);
  }
}
