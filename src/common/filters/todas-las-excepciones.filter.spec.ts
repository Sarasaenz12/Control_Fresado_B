import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Logger,
  type ArgumentsHost,
} from '@nestjs/common';
import { Conflicto } from '../errors/error-de-dominio.js';
import { TodasLasExcepcionesFilter } from './todas-las-excepciones.filter.js';

function ejecutar(excepcion: unknown) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({
        id: 'abc',
        originalUrl: '/api/x?token=secreto',
        url: '/x',
        method: 'GET',
      }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  new TodasLasExcepcionesFilter().catch(excepcion, host);
  return {
    estado: status.mock.calls[0][0] as number,
    cuerpo: json.mock.calls[0][0] as Record<string, unknown>,
  };
}

describe('TodasLasExcepcionesFilter', () => {
  beforeAll(() => Logger.overrideLogger(false)); // los 500 de las pruebas son esperados
  it('traduce un error de dominio con su código, detalle e id de petición', () => {
    const { estado, cuerpo } = ejecutar(
      new Conflicto('Factura repetida', 'FACTURA_DUPLICADA', {
        factura: 'F-1',
      }),
    );
    expect(estado).toBe(409);
    expect(cuerpo).toMatchObject({
      estado: 409,
      codigo: 'FACTURA_DUPLICADA',
      mensaje: 'Factura repetida',
      detalle: { factura: 'F-1' },
      idPeticion: 'abc',
      ruta: '/api/x',
    });
    expect(typeof cuerpo.fecha).toBe('string');
  });

  it('la ruta conserva el prefijo y descarta la query', () => {
    const { cuerpo } = ejecutar(new Conflicto('x'));
    expect(cuerpo.ruta).toBe('/api/x');
  });

  it('omite el detalle cuando no hay', () => {
    expect(ejecutar(new Conflicto('x')).cuerpo).not.toHaveProperty('detalle');
  });

  it('traduce excepciones HTTP de Nest', () => {
    expect(ejecutar(new ForbiddenException()).cuerpo).toMatchObject({
      estado: 403,
      codigo: 'SIN_PERMISO',
    });
    expect(
      ejecutar(new BadRequestException(['a falla', 'b falla'])).cuerpo.mensaje,
    ).toBe('a falla; b falla');
    expect(ejecutar(new HttpException('raro', 418)).cuerpo).toMatchObject({
      estado: 418,
      codigo: 'ERROR_HTTP',
      mensaje: 'raro',
    });
  });

  it('un error inesperado devuelve 500 genérico sin filtrar el mensaje interno', () => {
    const { estado, cuerpo } = ejecutar(
      new Error('password=secreta en la conexión'),
    );
    expect(estado).toBe(500);
    expect(cuerpo).toMatchObject({
      codigo: 'ERROR_INTERNO',
      mensaje: 'Ocurrió un error inesperado.',
    });
    expect(JSON.stringify(cuerpo)).not.toContain('secreta');
  });

  it('también cubre valores lanzados que no son Error', () => {
    expect(ejecutar('texto suelto').estado).toBe(500);
  });
});
