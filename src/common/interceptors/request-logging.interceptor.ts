import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';

/**
 * Una línea de log por petición: método, ruta, estado, duración e identificador.
 * Nunca registra cuerpo, cabeceras ni parámetros de consulta (pueden traer contraseñas o tokens).
 */
@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();
    const startedAt = Date.now();
    const path = req.originalUrl.split('?')[0];
    return next.handle().pipe(
      tap(() => {
        this.logger.log(
          `[${req.id ?? '-'}] ${req.method} ${path} ${res.statusCode} ${Date.now() - startedAt}ms`,
        );
      }),
    );
  }
}
