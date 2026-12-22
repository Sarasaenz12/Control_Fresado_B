import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '../../common/security/access-control.js';
import { RefreshCookie } from '../../common/security/refresh-cookie.js';
import type { Env } from '../../config/env.js';
import { AuthService, type AuthSession } from './application/auth.service.js';
import { loginSchema, type LoginDto } from './dto/login.dto.js';

/**
 * El token de acceso viaja en el cuerpo y el frontend lo guarda solo en memoria.
 * El de refresco va en una cookie que JavaScript no puede leer (`RefreshCookie`).
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookie: RefreshCookie;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService<Env, true>,
  ) {
    this.cookie = new RefreshCookie({
      name: 'refresh_token',
      path: '/api/auth',
      secure: config.get('NODE_ENV') === 'production',
      maxAgeSeconds: config.get('REFRESH_TOKEN_TTL_SECONDS'),
    });
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Inicia sesión con correo y contraseña' })
  async login(
    @Body({ schema: loginSchema }) body: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.login(body.email, body.password));
  }

  @Public() // se autentica con la cookie de refresco, no con el token de acceso
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Renueva la sesión con la cookie de refresco' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respond(res, await this.auth.refresh(this.cookie.read(req)));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Cierra la sesión: la revoca en el servidor y borra la cookie',
  })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.cookie.read(req));
    this.cookie.clear(res);
  }

  /** Guarda el refresh token en la cookie y devuelve el resto de la sesión. */
  private respond(res: Response, session: AuthSession) {
    this.cookie.write(res, session.refreshToken);
    return { user: session.user, accessToken: session.accessToken };
  }
}
