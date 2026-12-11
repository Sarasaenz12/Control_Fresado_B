import { Body, Controller, Get, Param, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { VerificationService } from './application/verification.service.js';
import {
  reprocessSchema,
  verifySchema,
  type ReprocessDto,
  type VerifyDto,
} from './dto/verification.dto.js';
import { ReprocessService } from './application/reprocess.service.js';

const idSchema = z.string().uuid();

/** Verificación de fresados: solo Camila. */
@ApiTags('verification')
@Roles('ADMIN')
@Controller('orders/:orderId')
export class VerificationController {
  constructor(
    private readonly verification: VerificationService,
    private readonly reprocess: ReprocessService,
  ) {}

  @Post('procedures/:procedureId/verifications')
  @ApiOperation({
    summary:
      'Confirma las piezas fresadas válidas de un procedimiento con un disco (advierte, sin bloquear, si el área no coincide)',
  })
  verify(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: verifySchema }) body: VerifyDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.verification.verify(
      orderId,
      procedureId,
      body,
      req.user!.userId,
    );
  }

  @Post('procedures/:procedureId/reprocesses')
  @ApiOperation({
    summary:
      'Registra un reproceso con motivo, enlazado al fresado original (que no se toca); no suma a las piezas válidas',
  })
  registerReprocess(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: reprocessSchema }) body: ReprocessDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.reprocess.register(
      orderId,
      procedureId,
      body,
      req.user!.userId,
    );
  }

  @Get('reprocesses')
  @ApiOperation({
    summary: 'Reprocesos de la orden, en el orden en que se registraron',
  })
  reprocesses(@Param('orderId', { schema: idSchema }) orderId: string) {
    return this.reprocess.list(orderId);
  }

  @Get('verification-status')
  @ApiOperation({
    summary:
      'Pedido vs fresado por procedimiento (faltan/sobran), avance y estado derivado de la orden',
  })
  status(@Param('orderId', { schema: idSchema }) orderId: string) {
    return this.verification.status(orderId);
  }

  @Get('verifications')
  @ApiOperation({
    summary: 'Verificaciones de la orden, en el orden en que se confirmaron',
  })
  list(@Param('orderId', { schema: idSchema }) orderId: string) {
    return this.verification.list(orderId);
  }
}
