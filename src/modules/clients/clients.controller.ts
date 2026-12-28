import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Forbidden } from '../../common/errors/domain-error.js';
import { Roles } from '../../common/security/access-control.js';
import type { AuthenticatedRequest } from '../auth/index.js';
import { ClientsService } from './application/clients.service.js';
import {
  createClientSchema,
  updateClientSchema,
  type CreateClientDto,
  type UpdateClientDto,
} from './dto/clients.dto.js';

const idSchema = z.string().uuid();

/**
 * Lista de clientes: Camila y Leidy (Edgar trabaja con el número de orden). No hay DELETE: un cliente se apaga. Eso y
 * cambiar su tipo o su ReTHUS lo hace solo Camila.
 */
@ApiTags('clients')
@Roles('ADMIN', 'RECEPTION')
@Controller('clients')
export class ClientsController {
  constructor(private readonly clients: ClientsService) {}

  @Get()
  @ApiOperation({ summary: 'Lista los clientes por nombre, también apagados' })
  list() {
    return this.clients.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta un cliente' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.clients.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Agrega un cliente (no necesita cuenta ni correo)' })
  create(@Body({ schema: createClientSchema }) body: CreateClientDto) {
    return this.clients.create(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Cambia los datos de un cliente, o lo apaga' })
  update(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateClientSchema }) body: UpdateClientDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const isAdmin = req.user!.role === 'ADMIN';
    if (body.active !== undefined && !isAdmin) {
      throw new Forbidden('Solo Camila apaga o prende un cliente.');
    }
    return this.clients.update(id, body, { canReclassify: isAdmin });
  }
}
