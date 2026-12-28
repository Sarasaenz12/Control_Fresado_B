import {
  Body,
  Controller,
  Get,
  HttpCode,
  Logger,
  Patch,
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
import { AccountEmailsService } from './application/account-emails.service.js';
import { ClientProfiles } from './application/client-profiles.js';
import {
  ClientAuthService,
  type ClientSession,
} from './application/client-auth.service.js';
import {
  confirmEmailSchema,
  loginClientSchema,
  registerClientSchema,
  requestResetSchema,
  resetPasswordSchema,
  updateProfileSchema,
  type ConfirmEmailDto,
  type LoginClientDto,
  type RegisterClientDto,
  type RequestResetDto,
  type ResetPasswordDto,
  type UpdateProfileDto,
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
  private readonly logger = new Logger(ClientAccountsController.name);

  constructor(
    private readonly auth: ClientAuthService,
    private readonly profiles: ClientProfiles,
    private readonly emails: AccountEmailsService,
    config: ConfigService<Env, true>,
  ) {
    this.cookie = new RefreshCookie({
      name: 'client_refresh_token',
      path: '/api/portal/auth',
      secure: config.get('NODE_ENV') === 'production',
      maxAgeSeconds: config.get('CLIENT_SESSION_TTL_SECONDS'),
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
    const { accountId, ...session } = await this.auth.register(input);
    this.inBackground(this.emails.sendConfirmation(accountId));
    return this.respond(res, session);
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
    return this.profiles.byId(accountId);
  }

  @ClientOnly()
  @Patch('me')
  @ApiOperation({ summary: 'El cliente cambia su nombre, celular o dirección' })
  updateMe(
    @ClientAccountId() accountId: string,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileDto,
  ) {
    return this.profiles.update(accountId, body);
  }

  @ClientOnly()
  @Post('me/email-confirmation')
  @HttpCode(204)
  @ApiOperation({ summary: 'Vuelve a enviar el correo de confirmación' })
  resendConfirmation(@ClientAccountId() accountId: string) {
    return this.emails.sendConfirmation(accountId);
  }

  @ClientOnly()
  @Post('me/confirm-email')
  @HttpCode(204)
  @ApiOperation({ summary: 'Confirma el correo con el código del enlace' })
  confirmEmail(
    @ClientAccountId() accountId: string,
    @Body({ schema: confirmEmailSchema }) { token }: ConfirmEmailDto,
  ) {
    return this.emails.confirm(accountId, token);
  }

  /** No espera el envío: tardar más con un correo que sí tiene cuenta diría que la tiene. */
  @Public()
  @Post('auth/forgot-password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Envía el enlace para cambiar la contraseña' })
  forgotPassword(
    @Body({ schema: requestResetSchema }) { email }: RequestResetDto,
  ) {
    this.inBackground(this.emails.requestReset(email));
  }

  @Public()
  @Post('auth/reset-password')
  @HttpCode(204)
  @ApiOperation({ summary: 'Cambia la contraseña con el código del enlace' })
  resetPassword(@Body({ schema: resetPasswordSchema }) body: ResetPasswordDto) {
    return this.emails.reset(body.token, body.password);
  }

  /** Un correo que falla no daña lo que la persona estaba haciendo: puede pedirlo otra vez. */
  private inBackground(task: Promise<void>) {
    task.catch((error: unknown) =>
      this.logger.error('No se pudo enviar un correo de cuenta', error),
    );
  }

  private respond(res: Response, session: ClientSession) {
    this.cookie.write(res, session.refreshToken);
    return { client: session.client, accessToken: session.accessToken };
  }
}
