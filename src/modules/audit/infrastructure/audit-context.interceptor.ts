import {
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { AuditContext } from '../application/audit-context.js';

/**
 * Deja al usuario autenticado disponible para la bitácora durante toda la petición. Corre después de los guards
 * (que ponen `req.user`), así que ya sabe quién es; en rutas públicas no hay actor.
 */
/**
 * Lo único que se lee de la petición. No se importa el tipo de `auth` a propósito: `auth` usa `users`, que escribe
 * en la bitácora, y esa vuelta sería un ciclo entre módulos.
 */
interface RequestWithUser {
  user?: { userId: string };
}

@Injectable()
export class AuditContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const actorId = request.user?.userId ?? null;
    return new Observable((subscriber) =>
      AuditContext.run(actorId, () => next.handle().subscribe(subscriber)),
    );
  }
}
