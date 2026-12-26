import { Controller, Get, Param } from '@nestjs/common';
import { z } from 'zod';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { ReprocessService } from './application/reprocess.service.js';
import { VerificationService } from './application/verification.service.js';

/** Vistas de varias órdenes (bandejas de discrepancias y reprocesos, fresados de un disco): solo Camila. */
const idSchema = z.string().uuid();

@ApiTags('verification')
@Roles('ADMIN')
@Controller()
export class VerificationOverviewController {
  constructor(
    private readonly verification: VerificationService,
    private readonly reprocess: ReprocessService,
  ) {}

  @Get('discrepancies')
  @ApiOperation({
    summary:
      'Procedimientos con piezas válidas de menos o de más en todas las órdenes (se corrigen solos al confirmar lo que faltaba)',
  })
  discrepancies() {
    return this.verification.discrepancies();
  }

  @Get('discrepancies/resolved')
  @ApiOperation({
    summary:
      'Discrepancias que ya se corrigieron, la más reciente primero, con las cantidades que tenían',
  })
  resolvedDiscrepancies() {
    return this.verification.resolvedDiscrepancies();
  }

  @Get('verification/overview')
  @ApiOperation({
    summary:
      'Resumen para el Inicio: órdenes por estado de verificación y las que faltan por verificar, la más reciente primero',
  })
  overview() {
    return this.verification.overview();
  }

  @Get('reprocesses')
  @ApiOperation({
    summary:
      'Todos los reprocesos, vigentes y revertidos, los más recientes primero, con su orden y su procedimiento',
  })
  reprocesses() {
    return this.reprocess.listAll();
  }

  @Get('discs/:id/milling')
  @ApiOperation({
    summary:
      'Ficha del disco: los fresados y los reprocesos hechos con él, vigentes y revertidos, los más recientes primero, con su orden',
  })
  async milling(@Param('id', { schema: idSchema }) id: string) {
    const verifications = await this.verification.listByDisc(id);
    return {
      verifications,
      reprocesses: await this.reprocess.listByDisc(id),
    };
  }
}
