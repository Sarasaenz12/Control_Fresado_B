import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/index.js';
import { Roles } from '../../common/security/access-control.js';
import { DiscsService } from './application/discs.service.js';
import {
  assignNumberSchema,
  correctNumberSchema,
  deliverSchema,
  historicalCodeSchema,
  listDiscsQuerySchema,
  returnDiscSchema,
  nextNumberQuerySchema,
  numberAvailabilityQuerySchema,
  type AssignNumberDto,
  type CorrectNumberDto,
  type DeliverDto,
  type HistoricalCodeDto,
  type ListDiscsQueryDto,
  type ReturnDiscDto,
  registerHistoricalSchema,
  type RegisterHistoricalDto,
  type NextNumberQueryDto,
  type NumberAvailabilityQueryDto,
} from './dto/discs.dto.js';
import { z } from 'zod';

const idSchema = z.string().uuid();

/** Discos y su numeración por series. Solo Camila (la vista de Edgar llega con «Mis discos»). */
@ApiTags('discs')
@Roles('ADMIN')
@Controller('discs')
export class DiscsController {
  constructor(private readonly discs: DiscsService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista discos (filtros: estado, referencia, sin número)',
  })
  list(@Query({ schema: listDiscsQuerySchema }) query: ListDiscsQueryDto) {
    const { unnumbered, ...filter } = query;
    return this.discs.list({ ...filter, unnumbered: unnumbered === 'true' });
  }

  // Esta ruta va antes que `:id` para que «next-number» no se lea como un id.
  @Get('next-number')
  @ApiOperation({
    summary:
      'Sugiere el siguiente número de una serie (NUMERIC #, PM PM##, J J##)',
  })
  nextNumber(
    @Query({ schema: nextNumberQuerySchema }) query: NextNumberQueryDto,
  ) {
    return this.discs.suggestNumber(query.series);
  }

  // También antes de `:id`.
  @Get('number-availability')
  @ApiOperation({
    summary:
      'Dice si un número está libre, lo tiene otro disco (TAKEN) o quedó quemado (BURNED)',
  })
  numberAvailability(
    @Query({ schema: numberAvailabilityQuerySchema })
    query: NumberAvailabilityQueryDto,
  ) {
    return this.discs.numberAvailability(query.series, query.sequence);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta un disco' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.discs.get(id);
  }

  @Get(':id/history')
  @ApiOperation({
    summary:
      'Ficha del disco: el ingreso del que salió (proveedor, factura, fecha) y sus periodos de uso, los más recientes primero',
  })
  history(@Param('id', { schema: idSchema }) id: string) {
    return this.discs.history(id);
  }

  @Post('historical')
  @ApiOperation({
    summary:
      'Registra un disco que ya estaba en uso o retirado antes de Vantia, sin ingreso; no suma existencias',
  })
  registerHistorical(
    @Body({ schema: registerHistoricalSchema }) body: RegisterHistoricalDto,
  ) {
    return this.discs.registerHistorical(body);
  }

  @Put(':id/number')
  @ApiOperation({
    summary:
      'Asigna el número (serie + secuencia) a un disco disponible sin número',
  })
  assign(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: assignNumberSchema }) body: AssignNumberDto,
  ) {
    return this.discs.assignNumber(id, body.series, body.sequence);
  }

  @Put(':id/number/correction')
  @ApiOperation({
    summary:
      'Corrige el número (motivo obligatorio): va a un número libre y el anterior queda quemado',
  })
  correct(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: correctNumberSchema }) body: CorrectNumberDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.discs.correctNumber(
      id,
      body.series,
      body.sequence,
      body.reason,
      req.user!.userId,
    );
  }

  @Put(':id/historical-code')
  @ApiOperation({
    summary:
      'Pone o quita el código histórico (etiqueta antigua fuera de las series; única, no cuenta en ningún contador)',
  })
  setHistoricalCode(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: historicalCodeSchema }) body: HistoricalCodeDto,
  ) {
    return this.discs.setHistoricalCode(id, body.code);
  }

  @Post(':id/delivery')
  @ApiOperation({
    summary:
      'Entrega el disco a un técnico: disponible → en uso y abre el periodo de uso (quién, cuándo, a quién)',
  })
  deliver(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: deliverSchema }) body: DeliverDto,
    @Req() req: AuthenticatedRequest,
  ) {
    // El guard de autenticación ya dejó al usuario; quien entrega es siempre quien hace la petición.
    return this.discs.deliver(id, body.recipientId, req.user!.userId);
  }

  @Post(':id/return')
  @ApiOperation({
    summary:
      'Registra la devolución (fecha final obligatoria): agotado → retirado; reutilizable → disponible con el mismo número',
  })
  returnDisc(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: returnDiscSchema }) body: ReturnDiscDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.discs.returnDisc(
      id,
      body.endDate,
      body.outcome,
      req.user!.userId,
    );
  }
}
