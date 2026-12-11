import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { StockService } from './application/stock.service.js';
import { stockQuerySchema, type StockQueryDto } from './dto/stock.dto.js';

/** Existencias por referencia. Solo lectura y solo Camila (Edgar ve únicamente sus discos asignados, en M3). */
@ApiTags('inventory')
@Roles('ADMIN')
@Controller('inventory/stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get()
  @ApiOperation({
    summary:
      'Existencias por referencia (disponibles, en uso, retirados) con aviso de stock bajo',
  })
  list(@Query({ schema: stockQuerySchema }) query: StockQueryDto) {
    const { onlyLow, ...filter } = query;
    return this.stock.list({ ...filter, onlyLow: onlyLow === 'true' });
  }
}
