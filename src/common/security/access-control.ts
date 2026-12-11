import { SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { Role } from './role.js';

const IS_PUBLIC = 'auth:isPublic';
const ROLES = 'auth:roles';

/** La ruta no exige sesión (login, refresh, health…). Todo lo demás la exige. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/**
 * Roles que pueden usar la ruta. Sin `@Roles`, la ruta es solo para ADMIN:
 * un endpoint nuevo nace cerrado y se abre a propósito.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);

/** Lectura de esas marcas; la usan los guards globales del módulo auth. */
export function isPublic(reflector: Reflector, context: ExecutionContext) {
  return !!reflector.getAllAndOverride<boolean | undefined>(IS_PUBLIC, [
    context.getHandler(),
    context.getClass(),
  ]);
}

export function allowedRoles(
  reflector: Reflector,
  context: ExecutionContext,
): readonly Role[] {
  return (
    reflector.getAllAndOverride<Role[] | undefined>(ROLES, [
      context.getHandler(),
      context.getClass(),
    ]) ?? ['ADMIN']
  );
}
