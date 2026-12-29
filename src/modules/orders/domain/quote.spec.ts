import { NO_CHARGE } from './order-price.js';
import type { Charge, ProcedureRecord } from './order.js';
import {
  answerQuote,
  hasPendingQuote,
  quoteStatusOf,
  startingAuthorization,
  valueQuote,
} from './quote.js';

const work = (
  charge: Partial<Charge> = {},
  authorization: ProcedureRecord['authorization'] = 'PENDING_QUOTE',
): ProcedureRecord => ({
  id: 'p1',
  workType: 'Barra',
  pieces: 1,
  teeth: null,
  color: null,
  answers: null,
  authorization,
  charge: { ...NO_CHARGE, ...charge },
});
const unanswered = work({ toQuote: true, unitPrice: 900_000, quoted: true });
const accepted = work({ unitPrice: 900_000, quoted: true }, 'AUTHORIZED');

describe('quoteStatusOf', () => {
  it('says what the quote is waiting for', () => {
    expect(quoteStatusOf(work({ toQuote: true }))).toBe('NEEDS_VALUE');
    expect(quoteStatusOf(unanswered)).toBe('AWAITING_ANSWER');
    expect(quoteStatusOf(accepted)).toBe('ACCEPTED');
  });
  it('a list price marked for quotation by Camila still needs its value', () => {
    expect(quoteStatusOf(work({ unitPrice: 100_000 }))).toBe('NEEDS_VALUE');
  });
  it('there is no quote in a work with a list price, or a rejected one', () => {
    expect(
      quoteStatusOf(work({ unitPrice: 100_000 }, 'AUTHORIZED')),
    ).toBeNull();
    expect(quoteStatusOf(work({ toQuote: true }, 'REJECTED'))).toBeNull();
  });
});

describe('hasPendingQuote', () => {
  it('is true only while some work waits for a value or an answer', () => {
    expect(hasPendingQuote([accepted, work()])).toBe(true);
    // Se está haciendo y le cambiaron el valor: no se detiene, pero falta la respuesta.
    expect(
      hasPendingQuote([{ ...unanswered, authorization: 'AUTHORIZED' }]),
    ).toBe(true);
    expect(
      hasPendingQuote([accepted, work({ toQuote: true }, 'REJECTED')]),
    ).toBe(false);
  });
});

describe('startingAuthorization', () => {
  it('a work to quote waits; the others are born authorized', () => {
    expect(startingAuthorization({ ...NO_CHARGE, toQuote: true })).toBe(
      'PENDING_QUOTE',
    );
    expect(startingAuthorization(NO_CHARGE)).toBe('AUTHORIZED');
    expect(startingAuthorization(undefined)).toBe('AUTHORIZED');
  });
});

describe('valueQuote', () => {
  const value = (
    w: ProcedureRecord,
    unitPrice = 1_100_000,
    reason: string | null = null,
    started = false,
  ) => valueQuote(w, { unitPrice, reason, started });

  it('writes the value and waits for the answer', () => {
    expect(value(work({ toQuote: true }), 900_000)).toEqual({
      ok: true,
      authorization: 'PENDING_QUOTE',
      charge: { unitPrice: 900_000, toQuote: true, units: null, quoted: true },
    });
  });
  it('is corrected freely before the answer', () => {
    expect(value(unanswered)).toMatchObject({
      ok: true,
      charge: { unitPrice: 1_100_000 },
    });
  });
  it('after the answer it needs a reason and waits again', () => {
    expect(value(accepted)).toMatchObject({
      ok: false,
      code: 'QUOTE_REASON_REQUIRED',
    });
    expect(value(accepted, 1_100_000, 'Una pieza más')).toMatchObject({
      ok: true,
      authorization: 'PENDING_QUOTE',
      charge: { toQuote: true },
    });
  });
  it('does not stop what is already being made', () => {
    expect(value(accepted, 1_100_000, 'Una pieza más', true)).toMatchObject({
      ok: true,
      authorization: 'AUTHORIZED',
      charge: { toQuote: true },
    });
  });
  it('refuses the same value and works that are not quoted', () => {
    expect(value(unanswered, 900_000)).toMatchObject({
      code: 'QUOTE_UNCHANGED',
    });
    expect(value(work({ unitPrice: 100_000 }, 'AUTHORIZED'))).toMatchObject({
      code: 'WORK_NOT_QUOTED',
    });
  });
});

describe('answerQuote', () => {
  const answer = (
    w: ProcedureRecord,
    result: 'ACCEPTED' | 'APPROVED' | 'REJECTED',
    reason: string | null = null,
    started = false,
  ) => answerQuote(w, { answer: result, reason, started });

  it('accepted or approved: it is charged and goes on', () => {
    const done = {
      ok: true,
      authorization: 'AUTHORIZED',
      charge: { unitPrice: 900_000, toQuote: false, quoted: true },
    };
    expect(answer(unanswered, 'ACCEPTED')).toMatchObject(done);
    expect(answer(unanswered, 'APPROVED', 'Ya lo habló')).toMatchObject(done);
  });
  it('approving without asking the client needs a reason', () => {
    expect(answer(unanswered, 'APPROVED')).toMatchObject({
      code: 'QUOTE_REASON_REQUIRED',
    });
  });
  it('not accepted: the work is rejected, unless it is already being made', () => {
    expect(answer(unanswered, 'REJECTED')).toMatchObject({
      ok: true,
      authorization: 'REJECTED',
    });
    expect(answer(unanswered, 'REJECTED', null, true)).toMatchObject({
      code: 'QUOTE_ALREADY_STARTED',
    });
  });
  it('there is nothing to answer without a value or once answered', () => {
    expect(answer(work({ toQuote: true }), 'ACCEPTED')).toMatchObject({
      code: 'QUOTE_VALUE_MISSING',
    });
    expect(answer(accepted, 'ACCEPTED')).toMatchObject({
      code: 'QUOTE_NOT_WAITING',
    });
  });
});
