import {
  BusinessRuleViolation,
  Conflict,
  DomainError,
  Forbidden,
  InvalidData,
  NotFound,
  TooManyAttempts,
  Unauthenticated,
} from './domain-error.js';

describe('domain errors', () => {
  it('each class fixes its HTTP status and default code', () => {
    expect(new NotFound('x')).toMatchObject({ status: 404, code: 'NOT_FOUND' });
    expect(new Conflict('x')).toMatchObject({ status: 409, code: 'CONFLICT' });
    expect(new BusinessRuleViolation('x')).toMatchObject({
      status: 422,
      code: 'BUSINESS_RULE',
    });
    expect(new Unauthenticated()).toMatchObject({
      status: 401,
      code: 'UNAUTHENTICATED',
    });
    expect(new Forbidden()).toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(new TooManyAttempts(30)).toMatchObject({
      status: 429,
      code: 'TOO_MANY_ATTEMPTS',
      details: { retryAfterSeconds: 30 },
    });
    expect(new InvalidData([])).toMatchObject({
      status: 400,
      code: 'VALIDATION',
    });
  });

  it('accepts a custom code and details', () => {
    const e = new Conflict('Número repetido', 'DUPLICATE_NUMBER', {
      number: '#228',
    });
    expect(e.code).toBe('DUPLICATE_NUMBER');
    expect(e.details).toEqual({ number: '#228' });
  });

  it('is an Error named after its class', () => {
    const e = new BusinessRuleViolation('x');
    expect(e).toBeInstanceOf(DomainError);
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('BusinessRuleViolation');
  });
});
