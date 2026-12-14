import { Body, Controller, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { CookieOptions, Request, Response } from 'express';
import { Public } from '../../common/security/access-control.js';
import type { Env } from '../../config/env.js';
import { AuthService, type AuthSession } from './application/auth.service.js';
import { loginSchema, type LoginDto } from './dto/login.dto.js';

const REFRESH_COOKIE = 'refresh_token';

/**
 * El token de acceso viaja en el cuerpo y el frontend lo guarda solo en memoria.
 * El de refresco va únicamente en una cookie HttpOnly (JavaScript no puede leerla, así un XSS no la roba),
 * limitada a /api/auth para que no viaje en el resto de las peticiones.
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  private readonly cookieOptions: CookieOptions;
  private readonly refreshMaxAgeMs: number;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService<Env, true>,
  ) {
    this.cookieOptions = {
      httpOnly: true,
      secure: config.get('NODE_ENV') === 'production',
      sameSite: 'strict',
      path: '/api/auth',
    };
    this.refreshMaxAgeMs = config.get('REFRESH_TOKEN_TTL_SECONDS') * 1000;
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
    return this.respond(res, await this.auth.refresh(this.cookieOf(req)));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Cierra la sesión: la revoca en el servidor y borra la cookie',
  })
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.cookieOf(req));
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions);
  }

  private cookieOf(req: Request): string | undefined {
    return (req.cookies as Record<string, string> | undefined)?.[
      REFRESH_COOKIE
    ];
  }

  /** Guarda el refresh token en la cookie y devuelve el resto de la sesión. */
  private respond(res: Response, session: AuthSession) {
    res.cookie(REFRESH_COOKIE, session.refreshToken, {
      ...this.cookieOptions,
      maxAge: this.refreshMaxAgeMs,
    });
    return { user: session.user, accessToken: session.accessToken };
  }
}
