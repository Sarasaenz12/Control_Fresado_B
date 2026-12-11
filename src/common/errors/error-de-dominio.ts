/**
 * Error de negocio con código estable y estado HTTP. Los casos de uso lanzan estos errores;
 * el filtro global los traduce a la respuesta JSON única de la API.
 */
export class ErrorDeDominio extends Error {
  constructor(
    readonly codigo: string,
    mensaje: string,
    readonly estado: number,
    readonly detalle?: unknown,
  ) {
    super(mensaje);
    this.name = new.target.name;
  }
}

/** 404 — el recurso pedido no existe. */
export class NoEncontrado extends ErrorDeDominio {
  constructor(mensaje: string, codigo = 'NO_ENCONTRADO', detalle?: unknown) {
    super(codigo, mensaje, 404, detalle);
  }
}

/** 409 — el estado actual lo impide (número repetido, factura duplicada…). */
export class Conflicto extends ErrorDeDominio {
  constructor(mensaje: string, codigo = 'CONFLICTO', detalle?: unknown) {
    super(codigo, mensaje, 409, detalle);
  }
}

/** 422 — la petición es válida pero rompe una regla del dominio. */
export class ReglaDeNegocio extends ErrorDeDominio {
  constructor(mensaje: string, codigo = 'REGLA_DE_NEGOCIO', detalle?: unknown) {
    super(codigo, mensaje, 422, detalle);
  }
}

/** 400 — datos de entrada inválidos (los produce la validación). */
export class DatosInvalidos extends ErrorDeDominio {
  constructor(detalle: { campo: string; mensaje: string }[]) {
    super('VALIDACION', 'Los datos enviados no son válidos.', 400, detalle);
  }
}
