import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { IntakesService } from './application/intakes.service.js';
import { idSchema } from './dto/catalogs.dto.js';
import { createIntakeSchema, type CreateIntakeDto } from './dto/intakes.dto.js';

/** Ingresos de discos. Solo Camila. No se editan ni se borran: una corrección se hará con reversión y rastro (M8). */
@ApiTags('inventory')
@Roles('ADMIN')
@Controller('inventory/intakes')
export class IntakesController {
  constructor(private readonly intakes: IntakesService) {}

  @Get()
  @ApiOperation({ summary: 'Lista los ingresos, el más reciente primero' })
  list() {
    return this.intakes.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta un ingreso con sus líneas' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.intakes.get(id);
  }

  @Post()
  @ApiOperation({
    summary:
      'Registra un ingreso: crea un disco disponible por unidad (proveedor nuevo se agrega al catálogo)',
  })
  create(@Body({ schema: createIntakeSchema }) body: CreateIntakeDto) {
    return this.intakes.create(body);
  }
}
