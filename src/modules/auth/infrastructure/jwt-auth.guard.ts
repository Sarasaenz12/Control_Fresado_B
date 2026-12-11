import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Unauthenticated } from '../../../common/errors/domain-error.js';
import { TokenService } from '../application/token-service.js';
import { isPublic } from '../../../common/security/access-control.js';
import type { AuthenticatedRequest } from './authenticated-request.js';

/** Guard global: toda ruta exige `Authorization: Bearer <token de acceso>` salvo las marcadas `@Public()`. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly tokens: TokenService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext) {
    if (isPublic(this.reflector, context)) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new Unauthenticated();

    request.user = await this.tokens.verifyAccess(token);
    return true;
  }
}
