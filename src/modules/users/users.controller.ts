import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/security/access-control.js';
import { UsersService } from './application/users.service.js';
import {
  createUserSchema,
  idSchema,
  setPasswordSchema,
  updateUserSchema,
  type CreateUserDto,
  type SetPasswordDto,
  type UpdateUserDto,
} from './dto/users.dto.js';

/** Administración de usuarios: solo Camila. No hay DELETE a propósito: se desactiva. */
@ApiTags('users')
@Roles('ADMIN')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Lista los usuarios' })
  list() {
    return this.users.list();
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta un usuario' })
  get(@Param('id', { schema: idSchema }) id: string) {
    return this.users.get(id);
  }

  @Post()
  @ApiOperation({ summary: 'Crea un usuario' })
  create(@Body({ schema: createUserSchema }) body: CreateUserDto) {
    return this.users.create(body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edita nombre, rol o activa/desactiva un usuario' })
  update(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUserDto,
  ) {
    return this.users.update(id, body);
  }

  @Put(':id/password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Define una contraseña nueva para el usuario' })
  async setPassword(
    @Param('id', { schema: idSchema }) id: string,
    @Body({ schema: setPasswordSchema }) body: SetPasswordDto,
  ) {
    await this.users.setPassword(id, body.password);
  }
}
