import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { ErrorDeDominio } from '../errors/error-de-dominio.js';
import type { ErrorRespuesta } from '../errors/error-respuesta.js';

const CODIGO_POR_ESTADO: Record<number, string> = {
  400: 'PETICION_INVALIDA',
  401: 'NO_AUTENTICADO',
  403: 'SIN_PERMISO',
  404: 'NO_ENCONTRADO',
  405: 'METODO_NO_PERMITIDO',
  409: 'CONFLICTO',
  413: 'CUERPO_DEMASIADO_GRANDE',
  422: 'REGLA_DE_NEGOCIO',
  429: 'DEMASIADAS_PETICIONES',
};

/** Traduce cualquier excepción a ErrorRespuesta. Los errores inesperados nunca filtran detalles internos. */
@Catch()
export class TodasLasExcepcionesFilter implements ExceptionFilter {
  private readonly logger = new Logger('Errores');

  catch(excepcion: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { id?: string; ruta?: string }>();
    const res = ctx.getResponse<Response>();

    const cuerpo = this.construir(excepcion, req);
    if (cuerpo.estado >= 500) {
      const err =
        excepcion instanceof Error ? excepcion : new Error(String(excepcion));
      this.logger.error(
        `[${cuerpo.idPeticion ?? '-'}] ${req.method} ${this.rutaDe(req)}: ${err.message}`,
        err.stack,
      );
    }
    res.status(cuerpo.estado).json(cuerpo);
  }

  private rutaDe(req: Request & { ruta?: string }) {
    return req.ruta ?? (req.originalUrl ?? req.url ?? '').split('?')[0];
  }

  private construir(
    excepcion: unknown,
    req: Request & { id?: string; ruta?: string },
  ): ErrorRespuesta {
    const base = {
      idPeticion: req.id,
      ruta: this.rutaDe(req),
      fecha: new Date().toISOString(),
    };

    if (excepcion instanceof ErrorDeDominio) {
      return {
        estado: excepcion.estado,
        codigo: excepcion.codigo,
        mensaje: excepcion.message,
        ...(excepcion.detalle !== undefined && { detalle: excepcion.detalle }),
        ...base,
      };
    }

    if (excepcion instanceof HttpException) {
      const estado = excepcion.getStatus();
      const r = excepcion.getResponse();
      const mensaje =
        typeof r === 'string'
          ? r
          : ((r as { message?: string | string[] }).message ??
            excepcion.message);
      return {
        estado,
        codigo: CODIGO_POR_ESTADO[estado] ?? 'ERROR_HTTP',
        mensaje: Array.isArray(mensaje) ? mensaje.join('; ') : String(mensaje),
        ...base,
      };
    }

    return {
      estado: 500,
      codigo: 'ERROR_INTERNO',
      mensaje: 'Ocurrió un error inesperado.',
      ...base,
    };
  }
}
