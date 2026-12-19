import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/index.js';
import { ChartsService } from './application/charts.service.js';
import {
  chartIdSchema,
  createChartSchema,
  updateChartSchema,
  type CreateChartDto,
  type UpdateChartDto,
} from './dto/charts.dto.js';

/** «Mis gráficas»: cada persona ve y cambia solo las suyas. Solo Camila (sin `@Roles` es ADMIN). */
@ApiTags('charts')
@Controller('charts')
export class ChartsController {
  constructor(private readonly charts: ChartsService) {}

  @Get()
  @ApiOperation({
    summary: 'Mis gráficas, la editada más recientemente primero',
  })
  list(@Req() req: AuthenticatedRequest) {
    return this.charts.list(req.user!.userId);
  }

  @Post()
  @ApiOperation({
    summary:
      'Guarda una gráfica (la agrupación tiene que ser de la métrica: CHART_INVALID_DIMENSION)',
  })
  create(
    @Body({ schema: createChartSchema }) body: CreateChartDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.charts.create(req.user!.userId, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita una gráfica propia' })
  update(
    @Param('id', { schema: chartIdSchema }) id: string,
    @Body({ schema: updateChartSchema }) body: UpdateChartDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.charts.update(req.user!.userId, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Borra una gráfica propia' })
  async remove(
    @Param('id', { schema: chartIdSchema }) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    await this.charts.remove(req.user!.userId, id);
  }
}
