import type { Request, Response } from 'express';
import { idPeticion } from './id-peticion.middleware.js';

function correr(entrante?: string) {
  const req = { header: () => entrante } as unknown as Request & {
    id?: string;
  };
  const setHeader = vi.fn();
  const next = vi.fn();
  idPeticion(req, { setHeader } as unknown as Response, next);
  return { req, setHeader, next };
}

describe('idPeticion', () => {
  it('genera un UUID cuando no llega ninguno', () => {
    const { req, setHeader, next } = correr();
    expect(req.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(setHeader).toHaveBeenCalledWith('x-request-id', req.id);
    expect(next).toHaveBeenCalled();
  });

  it('respeta un UUID entrante', () => {
    const uuid = '123e4567-e89b-12d3-a456-426614174000';
    expect(correr(uuid).req.id).toBe(uuid);
  });

  it('descarta un valor entrante que no es UUID (evita inyección en logs)', () => {
    const { req } = correr('malo\nlinea-falsa');
    expect(req.id).not.toContain('malo');
  });
});
