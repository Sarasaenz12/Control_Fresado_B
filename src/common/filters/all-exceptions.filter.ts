import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { DomainError } from '../errors/domain-error.js';
import type { ErrorResponse } from '../errors/error-response.js';

type TracedRequest = Request & { id?: string; requestPath?: string };

const CODE_BY_STATUS: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'BUSINESS_RULE',
  429: 'TOO_MANY_REQUESTS',
};

/** Traduce cualquier excepción a ErrorResponse. Los errores inesperados nunca filtran detalles internos. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errors');

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<TracedRequest>();
    const res = ctx.getResponse<Response>();

    const body = this.build(exception, req);
    if (body.status >= 500) {
      const err =
        exception instanceof Error ? exception : new Error(String(exception));
      this.logger.error(
        `[${body.requestId ?? '-'}] ${req.method} ${body.path}: ${err.message}`,
        err.stack,
      );
    }
    res.status(body.status).json(body);
  }

  /** Ruta pedida con prefijo y sin query (la middleware la guarda; si no, se deriva de la URL). */
  private pathOf(req: TracedRequest) {
    return req.requestPath ?? (req.originalUrl ?? req.url ?? '').split('?')[0];
  }

  private build(exception: unknown, req: TracedRequest): ErrorResponse {
    const base = {
      requestId: req.id,
      path: this.pathOf(req),
      timestamp: new Date().toISOString(),
    };

    if (exception instanceof DomainError) {
      return {
        status: exception.status,
        code: exception.code,
        message: exception.message,
        ...(exception.details !== undefined && { details: exception.details }),
        ...base,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      const message =
        typeof response === 'string'
          ? response
          : ((response as { message?: string | string[] }).message ??
            exception.message);
      return {
        status,
        code: CODE_BY_STATUS[status] ?? 'HTTP_ERROR',
        message: Array.isArray(message) ? message.join('; ') : String(message),
        ...base,
      };
    }

    return {
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'Ocurrió un error inesperado.',
      ...base,
    };
  }
}
