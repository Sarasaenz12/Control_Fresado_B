import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ConsolidatedService } from './application/consolidated.service.js';
import { InventoryReportsService } from './application/inventory-reports.service.js';
import {
  consolidatedQuerySchema,
  periodQuerySchema,
  stateQuerySchema,
  type ConsolidatedQueryDto,
  type PeriodQueryDto,
  type StateQueryDto,
} from './dto/reports.dto.js';

/** Reportes: solo Camila (sin `@Roles` la ruta es ADMIN). */
@ApiTags('reports')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly consolidated: ConsolidatedService,
    private readonly inventory: InventoryReportsService,
  ) {}

  @Get('consolidated')
  @ApiOperation({
    summary:
      'Consolidado de piezas fresadas válidas entre dos días del laboratorio: total y agrupado por día, mes, área, material y procedimiento (un solo conteo)',
  })
  get(@Query({ schema: consolidatedQuerySchema }) query: ConsolidatedQueryDto) {
    return this.consolidated.get(query.from, query.to);
  }

  @Get('inventory/stock')
  @ApiOperation({
    summary:
      'Existencias ahora por referencia (disponibles, en uso, retirados y aviso de stock bajo); filtra por material y referencia',
  })
  stock(@Query({ schema: stateQuerySchema }) q: StateQueryDto) {
    return this.inventory.stock(q);
  }

  @Get('inventory/in-use')
  @ApiOperation({
    summary:
      'Discos que están ahora en producción y desde cuándo (días en uso)',
  })
  inUse(@Query({ schema: stateQuerySchema }) q: StateQueryDto) {
    return this.inventory.inUse(q);
  }

  @Get('inventory/movements')
  @ApiOperation({
    summary:
      'Ingresos, entregas y devoluciones de discos en un periodo, en orden cronológico',
  })
  movements(@Query({ schema: periodQuerySchema }) q: PeriodQueryDto) {
    return this.inventory.movements(q);
  }

  @Get('inventory/usage-times')
  @ApiOperation({
    summary:
      'Duración de cada uso terminado en el periodo (por el día de la devolución), con promedios',
  })
  usageTimes(@Query({ schema: periodQuerySchema }) q: PeriodQueryDto) {
    return this.inventory.usageTimes(q);
  }

  @Get('inventory/purchases')
  @ApiOperation({
    summary:
      'Compras por proveedor en un periodo: facturas, discos y detalle por referencia',
  })
  purchases(@Query({ schema: periodQuerySchema }) q: PeriodQueryDto) {
    return this.inventory.purchases(q);
  }
}
