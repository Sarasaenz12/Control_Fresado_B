import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { VerificationService } from './application/verification.service.js';
import {
  millingSchema,
  reprocessMillingSchema,
  reprocessSchema,
  revertSchema,
  verifySchema,
  type MillingDto,
  type ReprocessDto,
  type ReprocessMillingDto,
  type RevertDto,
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

  @Post('procedures/:procedureId/milling')
  @ApiOperation({
    summary:
      'Confirma de una vez todos los discos con que se fresó un procedimiento, con la fecha de fresado y las observaciones (todos o ninguno)',
  })
  verifyMany(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: millingSchema }) body: MillingDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.verification.verifyMany(
      orderId,
      procedureId,
      body,
      req.user!.userId,
    );
  }

  @Post('procedures/:procedureId/reprocess-milling')
  @ApiOperation({
    summary:
      'Registra de una vez un reproceso hecho con uno o varios discos (todos o ninguno)',
  })
  registerReprocessMilling(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: reprocessMillingSchema }) body: ReprocessMillingDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.reprocess.registerMany(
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

  @Post('verifications/:id/revert')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Revierte una verificación con motivo: se conserva marcada y deja de contar (la corrección es confirmar de nuevo)',
  })
  revertVerification(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: revertSchema }) body: RevertDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.verification.revert(orderId, id, body.reason, req.user!.userId);
  }

  @Post('reprocesses/:id/revert')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Revierte un reproceso con motivo: se conserva marcado y deja de contar',
  })
  revertReprocess(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: revertSchema }) body: RevertDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.reprocess.revert(orderId, id, body.reason, req.user!.userId);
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
