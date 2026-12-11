import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  Forbidden,
  Unauthenticated,
} from '../../../common/errors/domain-error.js';
import {
  allowedRoles,
  isPublic,
} from '../../../common/security/access-control.js';
import type { AuthenticatedRequest } from './authenticated-request.js';

/** Guard global que corre después de `JwtAuthGuard`: comprueba el rol contra `@Roles()`. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    if (isPublic(this.reflector, context)) return true;

    const { user } = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!user) throw new Unauthenticated();
    if (!allowedRoles(this.reflector, context).includes(user.role)) {
      throw new Forbidden();
    }
    return true;
  }
}
