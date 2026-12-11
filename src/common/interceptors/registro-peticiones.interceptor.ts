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
export class RegistroPeticionesInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(
    contexto: ExecutionContext,
    siguiente: CallHandler,
  ): Observable<unknown> {
    const http = contexto.switchToHttp();
    const req = http.getRequest<Request & { id?: string }>();
    const res = http.getResponse<Response>();
    const inicio = Date.now();
    const ruta = req.originalUrl.split('?')[0];
    return siguiente.handle().pipe(
      tap(() => {
        this.logger.log(
          `[${req.id ?? '-'}] ${req.method} ${ruta} ${res.statusCode} ${Date.now() - inicio}ms`,
        );
      }),
    );
  }
}
