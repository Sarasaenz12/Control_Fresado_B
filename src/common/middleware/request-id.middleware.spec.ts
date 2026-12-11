import type { Request, Response } from 'express';
import { requestId } from './request-id.middleware.js';

function run(incoming?: string) {
  const req = { header: () => incoming } as unknown as Request & {
    id?: string;
  };
  const setHeader = vi.fn();
  const next = vi.fn();
  requestId(req, { setHeader } as unknown as Response, next);
  return { req, setHeader, next };
}

describe('requestId', () => {
  it('generates a UUID when none arrives', () => {
    const { req, setHeader, next } = run();
    expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(setHeader).toHaveBeenCalledWith('x-request-id', req.id);
    expect(next).toHaveBeenCalled();
  });

  it('keeps an incoming UUID', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    expect(run(uuid).req.id).toBe(uuid);
  });

  it('discards a non-UUID incoming value (prevents log injection)', () => {
    const { req } = run('bad\nfake-line');
    expect(req.id).not.toContain('bad');
  });
});
