import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { Roles } from '../../common/security/access-control.js';
import { ClientsService } from './application/clients.service.js';
import {
  createClientSchema,
  updateClientSchema,
  type CreateClientDto,
  type UpdateClientDto,
} from './dto/clients.dto.js';

const idSchema = z.string().uuid();

/** Lista de clientes. Solo Camila: Edgar trabaja con el número de orden. No hay DELETE: un cliente se apaga. */
@ApiTags('clients')
@Roles('ADMIN')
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
  ) {
    return this.clients.update(id, body);
  }
}
