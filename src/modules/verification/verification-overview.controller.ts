import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { ReprocessService } from './application/reprocess.service.js';
import { VerificationService } from './application/verification.service.js';

/** Vistas de todas las órdenes (bandejas de discrepancias y de reprocesos): solo Camila. */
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

  @Get('reprocesses')
  @ApiOperation({
    summary:
      'Todos los reprocesos, vigentes y revertidos, los más recientes primero, con su orden y su procedimiento',
  })
  reprocesses() {
    return this.reprocess.listAll();
  }
}
