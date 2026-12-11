import {
  Logger,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { RequestLoggingInterceptor } from './request-logging.interceptor.js';

function contextFor(req: object, res: object) {
  return {
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  } as unknown as ExecutionContext;
}

describe('RequestLoggingInterceptor', () => {
  afterEach(() => vi.restoreAllMocks());

  it('logs one line with id, method, path, status and duration', async () => {
    const log = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const context = contextFor(
      { id: 'abc', method: 'GET', originalUrl: '/api/discs' },
      { statusCode: 200 },
    );
    await lastValueFrom(
      new RequestLoggingInterceptor().intercept(context, {
        handle: () => of('x'),
      } as CallHandler),
    );
    expect(log).toHaveBeenCalledOnce();
    expect(log.mock.calls[0][0]).toMatch(
      /^\[abc\] GET \/api\/discs 200 \d+ms$/,
    );
  });

  it('never logs the query string (it may carry tokens or passwords)', async () => {
    const log = vi
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const context = contextFor(
      { method: 'POST', originalUrl: '/api/auth/login?password=secret' },
      { statusCode: 401 },
    );
    await lastValueFrom(
      new RequestLoggingInterceptor().intercept(context, {
        handle: () => of(null),
      } as CallHandler),
    );
    expect(String(log.mock.calls[0][0])).not.toContain('secret');
    expect(String(log.mock.calls[0][0])).toContain('[-]');
  });
});
