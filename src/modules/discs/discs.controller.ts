import { Body, Controller, Get, Param, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { DiscsService } from './application/discs.service.js';
import {
  assignNumberSchema,
  historicalCodeSchema,
  listDiscsQuerySchema,
  nextNumberQuerySchema,
  type AssignNumberDto,
  type HistoricalCodeDto,
  type ListDiscsQueryDto,
  type NextNumberQueryDto,
} from './dto/discs.dto.js';
import { z } from 'zod';

const idSchema = z.string().uuid();

/** Discos y su numeración por series. Solo Camila (la vista de Edgar llega con «Mis discos»). */
@ApiTags('discs')
@Roles('ADMIN')
@Controller('discs')
export class DiscsController {
  constructor(private readonly discs: DiscsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista discos (filtros: estado, referencia, sin número)',
  })
  list(@Query({ schema: listDiscsQuerySchema }) query: ListDiscsQueryDto) {
    const { unnumbered, ...filter } = query;
    return this.discs.list({ ...filter, unnumbered: unnumbered === 'true' });
  }

  // Esta ruta va antes que `:id` para que «next-number» no se lea como un id.
  @Get('next-number')
  @ApiOperation({
    summary:
      'Sugiere el siguiente número de una serie (NUMERIC #, PM PM##, J J##)',
  })
  nextNumber(
    @Query({ schema: nextNumberQuerySchema }) query: NextNumberQueryDto,
  ) {
    return this.discs.suggestNumber(query.series);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta un disco' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.discs.get(id);
  }

  @Put(':id/number')
  @ApiOperation({
    summary:
      'Asigna el número (serie + secuencia) a un disco disponible sin número',
  })
  assign(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: assignNumberSchema }) body: AssignNumberDto,
  ) {
    return this.discs.assignNumber(id, body.series, body.sequence);
  }

  @Put(':id/historical-code')
  @ApiOperation({
    summary:
      'Pone o quita el código histórico (etiqueta antigua fuera de las series; única, no cuenta en ningún contador)',
  })
  setHistoricalCode(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: historicalCodeSchema }) body: HistoricalCodeDto,
  ) {
    return this.discs.setHistoricalCode(id, body.code);
  }
}
