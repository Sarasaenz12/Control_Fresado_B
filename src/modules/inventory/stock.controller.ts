import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { StockService } from './application/stock.service.js';
import {
  generalMinStockSchema,
  stockQuerySchema,
  type GeneralMinStockDto,
  type StockQueryDto,
} from './dto/stock.dto.js';

/** Existencias por referencia. Solo Camila (Edgar ve únicamente sus discos asignados, en M3). */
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

  @Get('minimum')
  @ApiOperation({
    summary: 'Mínimo general: el de las referencias sin uno propio',
  })
  minimum() {
    return this.stock.generalMinimum();
  }

  @Put('minimum')
  @ApiOperation({ summary: 'Cambia el mínimo general (null lo quita)' })
  setMinimum(
    @Body({ schema: generalMinStockSchema }) body: GeneralMinStockDto,
  ) {
    return this.stock.setGeneralMinimum(body.minStock);
  }
}
