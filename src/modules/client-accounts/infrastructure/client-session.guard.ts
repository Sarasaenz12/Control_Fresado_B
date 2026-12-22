import {
  applyDecorators,
  createParamDecorator,
  Injectable,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { Unauthenticated } from '../../../common/errors/domain-error.js';
import { Public } from '../../../common/security/access-control.js';
import { ClientTokenService } from '../application/client-token-service.js';

type ClientRequest = Request & { clientAccountId?: string };

/** Exige la sesión de un cliente. Deja la cuenta en `clientAccountId`, nunca en `user`, que es de los trabajadores. */
@Injectable()
export class ClientSessionGuard implements CanActivate {
  constructor(private readonly tokens: ClientTokenService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<ClientRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new Unauthenticated();
    request.clientAccountId = await this.tokens.verifyAccess(token);
    return true;
  }
}

/** Ruta del catálogo: `Public()` la saca de los guards de los trabajadores y el suyo la cierra a los clientes. */
export const ClientOnly = () =>
  applyDecorators(Public(), UseGuards(ClientSessionGuard));

/** Id de la cuenta que hace la petición; solo en rutas `@ClientOnly()`. */
export const ClientAccountId = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<ClientRequest>().clientAccountId,
);
