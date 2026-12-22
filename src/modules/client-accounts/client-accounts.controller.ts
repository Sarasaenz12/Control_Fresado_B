import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/security/access-control.js';
import { RefreshCookie } from '../../common/security/refresh-cookie.js';
import type { Env } from '../../config/env.js';
import {
  ClientAuthService,
  type ClientSession,
} from './application/client-auth.service.js';
import {
  loginClientSchema,
  registerClientSchema,
  type LoginClientDto,
  type RegisterClientDto,
} from './dto/client-accounts.dto.js';
import {
  ClientAccountId,
  ClientOnly,
} from './infrastructure/client-session.guard.js';

/** Cuenta de los clientes en el catálogo. Nada de aquí sirve en el aplicativo de los trabajadores (`/api/auth`). */
@ApiTags('portal')
@Controller('portal')
export class ClientAccountsController {
  private readonly cookie: RefreshCookie;

  constructor(
    private readonly auth: ClientAuthService,
    config: ConfigService<Env, true>,
  ) {
    this.cookie = new RefreshCookie({
      name: 'client_refresh_token',
      path: '/api/portal/auth',
      secure: config.get('NODE_ENV') === 'production',
      maxAgeSeconds: config.get('REFRESH_TOKEN_TTL_SECONDS'),
    });
  }

  @Public()
  @Post('auth/register')
  @ApiOperation({ summary: 'Crea la cuenta de un cliente y entra de una vez' })
  async register(
    @Body({ schema: registerClientSchema })
    { acceptsDataPolicy: _, ...input }: RegisterClientDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.register(input));
  }

  @Public()
  @Post('auth/login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Un cliente entra con correo y contraseña' })
  async login(
    @Body({ schema: loginClientSchema }) body: LoginClientDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.login(body.email, body.password));
  }

  @Public() // se autentica con la cookie de refresco
  @Post('auth/refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Renueva la sesión de un cliente con su cookie' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.refresh(this.cookie.read(req)));
  }

  @Public()
  @Post('auth/logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cierra la sesión de un cliente' })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.cookie.read(req));
    this.cookie.clear(res);
  }

  @ClientOnly()
  @Get('me')
  @ApiOperation({ summary: 'Perfil del cliente que tiene la sesión' })
  me(@ClientAccountId() accountId: string) {
    return this.auth.me(accountId);
  }

  private respond(res: Response, session: ClientSession) {
    this.cookie.write(res, session.refreshToken);
    return { client: session.client, accessToken: session.accessToken };
  }
}
