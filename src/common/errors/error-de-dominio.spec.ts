import {
  Conflicto,
  DatosInvalidos,
  ErrorDeDominio,
  NoEncontrado,
  ReglaDeNegocio,
} from './error-de-dominio.js';

describe('errores de dominio', () => {
  it('cada clase fija su estado HTTP y su código por defecto', () => {
    expect(new NoEncontrado('x')).toMatchObject({
      estado: 404,
      codigo: 'NO_ENCONTRADO',
    });
    expect(new Conflicto('x')).toMatchObject({
      estado: 409,
      codigo: 'CONFLICTO',
    });
    expect(new ReglaDeNegocio('x')).toMatchObject({
      estado: 422,
      codigo: 'REGLA_DE_NEGOCIO',
    });
    expect(new DatosInvalidos([])).toMatchObject({
      estado: 400,
      codigo: 'VALIDACION',
    });
  });

  it('acepta un código propio y un detalle', () => {
    const e = new Conflicto('Número repetido', 'NUMERO_DUPLICADO', {
      numero: '#228',
    });
    expect(e.codigo).toBe('NUMERO_DUPLICADO');
    expect(e.detalle).toEqual({ numero: '#228' });
  });

  it('es un Error con el nombre de su clase', () => {
    const e = new ReglaDeNegocio('x');
    expect(e).toBeInstanceOf(ErrorDeDominio);
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('ReglaDeNegocio');
  });
});
