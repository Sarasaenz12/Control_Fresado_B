import { Module } from '@nestjs/common';
import { ChartsService } from './application/charts.service.js';
import { ChartRepository } from './application/ports.js';
import { ChartsController } from './charts.controller.js';
import { PrismaChartRepository } from './infrastructure/prisma-chart-repository.js';

/** Módulo Charts: las gráficas guardadas de «Mis gráficas». Sin API pública para otros módulos. */
@Module({
  controllers: [ChartsController],
  providers: [
    { provide: ChartRepository, useClass: PrismaChartRepository },
    {
      provide: ChartsService,
      inject: [ChartRepository],
      useFactory: (repository: ChartRepository) =>
        new ChartsService(repository),
    },
  ],
})
export class ChartsModule {}
