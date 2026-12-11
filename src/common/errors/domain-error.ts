/**
 * Error de negocio con código estable y estado HTTP. Los casos de uso lanzan estos errores;
 * el filtro global los traduce a la respuesta JSON única de la API.
 * Los códigos están en inglés (contrato con el frontend); los mensajes, en español (los lee el usuario).
 */
export class DomainError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

/** 404 — el recurso pedido no existe. */
export class NotFound extends DomainError {
  constructor(message: string, code = 'NOT_FOUND', details?: unknown) {
    super(code, message, 404, details);
  }
}

/** 409 — el estado actual lo impide (número repetido, factura duplicada…). */
export class Conflict extends DomainError {
  constructor(message: string, code = 'CONFLICT', details?: unknown) {
    super(code, message, 409, details);
  }
}

/** 422 — la petición es válida pero rompe una regla del dominio. */
export class BusinessRuleViolation extends DomainError {
  constructor(message: string, code = 'BUSINESS_RULE', details?: unknown) {
    super(code, message, 422, details);
  }
}

/** 502 — un servicio externo (p. ej. Google) falló; reintentar más tarde no duplica nada. */
export class UpstreamUnavailable extends DomainError {
  constructor(message: string, code = 'UPSTREAM_UNAVAILABLE') {
    super(code, message, 502);
  }
}

/** 401 — falta autenticarse o las credenciales no sirven. */
export class Unauthenticated extends DomainError {
  constructor(message = 'Debes iniciar sesión.', code = 'UNAUTHENTICATED') {
    super(code, message, 401);
  }
}

/** 403 — la persona está autenticada pero su rol no permite la acción. */
export class Forbidden extends DomainError {
  constructor(
    message = 'No tienes permiso para hacer esto.',
    code = 'FORBIDDEN',
  ) {
    super(code, message, 403);
  }
}

/** 429 — demasiados intentos; `details.retryAfterSeconds` dice cuándo volver a intentar. */
export class TooManyAttempts extends DomainError {
  constructor(retryAfterSeconds: number) {
    super(
      'TOO_MANY_ATTEMPTS',
      'Demasiados intentos fallidos. Espera un momento antes de volver a intentar.',
      429,
      { retryAfterSeconds },
    );
  }
}

/** 400 — datos de entrada inválidos (los produce la validación). */
export class InvalidData extends DomainError {
  constructor(details: { field: string; message: string }[]) {
    super('VALIDATION', 'Los datos enviados no son válidos.', 400, details);
  }
}
