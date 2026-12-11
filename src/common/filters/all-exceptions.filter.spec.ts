import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  Logger,
  type ArgumentsHost,
} from '@nestjs/common';
import { Conflict } from '../errors/domain-error.js';
import { AllExceptionsFilter } from './all-exceptions.filter.js';

function run(exception: unknown) {
  const json = vi.fn();
  const status = vi.fn().mockReturnValue({ json });
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({
        id: 'abc',
        originalUrl: '/api/x?token=secret',
        url: '/x',
        method: 'GET',
      }),
      getResponse: () => ({ status }),
    }),
  } as unknown as ArgumentsHost;
  new AllExceptionsFilter().catch(exception, host);
  return {
    status: status.mock.calls[0][0] as number,
    body: json.mock.calls[0][0] as Record<string, unknown>,
  };
}

describe('AllExceptionsFilter', () => {
  beforeAll(() => Logger.overrideLogger(false)); // los 500 de las pruebas son esperados

  it('translates a domain error with its code, details and request id', () => {
    const { status, body } = run(
      new Conflict('Factura repetida', 'DUPLICATE_INVOICE', { invoice: 'F-1' }),
    );
    expect(status).toBe(409);
    expect(body).toMatchObject({
      status: 409,
      code: 'DUPLICATE_INVOICE',
      message: 'Factura repetida',
      details: { invoice: 'F-1' },
      requestId: 'abc',
      path: '/api/x',
    });
    expect(typeof body.timestamp).toBe('string');
  });

  it('keeps the /api prefix and drops the query string in the path', () => {
    expect(run(new Conflict('x')).body.path).toBe('/api/x');
  });

  it('omits details when there are none', () => {
    expect(run(new Conflict('x')).body).not.toHaveProperty('details');
  });

  it('translates Nest HTTP exceptions', () => {
    expect(run(new ForbiddenException()).body).toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(
      run(new BadRequestException(['a falla', 'b falla'])).body.message,
    ).toBe('a falla; b falla');
    expect(run(new HttpException('raro', 418)).body).toMatchObject({
      status: 418,
      code: 'HTTP_ERROR',
      message: 'raro',
    });
  });

  it('an unexpected error returns a generic 500 without leaking its message', () => {
    const { status, body } = run(new Error('password=secreta en la conexión'));
    expect(status).toBe(500);
    expect(body).toMatchObject({
      code: 'INTERNAL_ERROR',
      message: 'Ocurrió un error inesperado.',
    });
    expect(JSON.stringify(body)).not.toContain('secreta');
  });

  it('also covers thrown values that are not Errors', () => {
    expect(run('loose text').status).toBe(500);
  });
});
