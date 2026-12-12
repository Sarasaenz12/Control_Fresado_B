import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConsolidatedService } from './application/consolidated.service.js';
import {
  consolidatedQuerySchema,
  type ConsolidatedQueryDto,
} from './dto/reports.dto.js';

/** Reportes: solo Camila (sin `@Roles` la ruta es ADMIN). */
@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly consolidated: ConsolidatedService) {}

  @Get('consolidated')
  @ApiOperation({
    summary:
      'Consolidado de piezas fresadas válidas entre dos días del laboratorio: total y agrupado por día, mes, área, material y procedimiento (un solo conteo)',
  })
  get(@Query({ schema: consolidatedQuerySchema }) query: ConsolidatedQueryDto) {
    return this.consolidated.get(query.from, query.to);
  }
}
