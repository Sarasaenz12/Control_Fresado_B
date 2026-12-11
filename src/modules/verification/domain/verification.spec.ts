import {
  areaWarning,
  discAreaOf,
  findVerificationProblem,
} from './verification.js';

describe('discAreaOf', () => {
  it.each([
    ['J', 'CLINIC'],
    ['NUMERIC', 'LAB'],
    ['PM', 'LAB'],
    [null, null], // sin número no se sabe para quién es: no se inventa
  ] as const)('series %s → %s', (series, area) => {
    expect(discAreaOf(series)).toBe(area);
  });
});

describe('areaWarning', () => {
  it('warns when the disc was for the other area (never blocks)', () => {
    expect(areaWarning('CLINIC', 'LAB')).toBe(true);
    expect(areaWarning('LAB', 'CLINIC')).toBe(true);
  });
  it('no warning when the areas match or the disc area is unknown', () => {
    expect(areaWarning('LAB', 'LAB')).toBe(false);
    expect(areaWarning(null, 'CLINIC')).toBe(false);
  });
});

describe('findVerificationProblem', () => {
  const ok = { authorization: 'AUTHORIZED', everDelivered: true } as const;
  it('accepts an authorized procedure and a disc that was delivered', () => {
    expect(findVerificationProblem(ok)).toBeNull();
  });
  it.each(['PENDING_QUOTE', 'REJECTED'] as const)(
    'refuses a %s procedure',
    (authorization) => {
      expect(findVerificationProblem({ ...ok, authorization })?.code).toBe(
        'PROCEDURE_NOT_VERIFIABLE',
      );
    },
  );
  it('refuses a disc that was never delivered', () => {
    expect(findVerificationProblem({ ...ok, everDelivered: false })?.code).toBe(
      'DISC_NOT_DELIVERED',
    );
  });
});
