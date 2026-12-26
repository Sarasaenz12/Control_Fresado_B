import { findPaymentProblem, type NewPaymentInput } from './payment.js';

const payment = (over: Partial<NewPaymentInput> = {}): NewPaymentInput => ({
  amount: 150_000,
  paidOn: '2026-12-26',
  method: 'TRANSFER',
  reference: null,
  ...over,
});
const at = (due: number | null) => ({ due, today: '2026-12-26' });

describe('findPaymentProblem', () => {
  it('accepts up to what is owed, today or before', () => {
    expect(findPaymentProblem(payment(), at(150_000))).toBeNull();
    expect(
      findPaymentProblem(payment({ paidOn: '2026-12-20' }), at(300_000)),
    ).toBeNull();
  });
  it('has no ceiling while the total can still go up', () => {
    expect(findPaymentProblem(payment(), at(null))).toBeNull();
  });
  it.each([
    [payment({ amount: 150_001 }), 150_000, 'PAYMENT_TOO_HIGH'],
    [payment(), 0, 'ORDER_ALREADY_PAID'],
    [payment({ paidOn: '2026-12-27' }), 300_000, 'PAYMENT_IN_FUTURE'],
    [payment({ method: 'OTHER' }), 300_000, 'PAYMENT_REFERENCE_REQUIRED'],
  ])('refuses %o owing %i: %s', (p, due, code) => {
    expect(findPaymentProblem(p, at(due))?.code).toBe(code);
  });
});
