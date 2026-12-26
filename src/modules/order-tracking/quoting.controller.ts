import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import {
  answerQuoteSchema,
  setQuoteSchema,
  type AnswerQuoteDto,
  type SetQuoteDto,
} from '../orders/index.js';
import { QuotingService } from './application/quoting.service.js';

const idSchema = z.string().uuid();

/** Cotizar los trabajos «A cotizar»: Camila y Leidy. El técnico no ve valores. */
@ApiTags('orders')
@Roles('ADMIN', 'RECEPTION')
@Controller('orders/:orderId/procedures/:procedureId/quote')
export class QuotingController {
  constructor(private readonly quoting: QuotingService) {}

  @Put()
  @ApiOperation({
    summary:
      'Escribe o corrige el valor por unidad; si ya se había aceptado pide motivo y vuelve a esperar respuesta',
  })
  setValue(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: setQuoteSchema }) body: SetQuoteDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quoting.setValue(
      { orderId, procedureId, changedById: req.user!.userId },
      body,
    );
  }

  @Post('answer')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Anota si el cliente aceptó o no, o la aprueba sin preguntarle (APPROVED, con motivo)',
  })
  answer(
    @Param('orderId', { schema: idSchema }) orderId: string,
    @Param('procedureId', { schema: idSchema }) procedureId: string,
    @Body({ schema: answerQuoteSchema }) body: AnswerQuoteDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quoting.answer(
      { orderId, procedureId, changedById: req.user!.userId },
      body,
    );
  }
}
