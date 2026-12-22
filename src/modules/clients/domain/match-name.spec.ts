import { matchClientByName } from './match-name.js';

const client = (id: string, name: string, over = {}) => ({
  id,
  name,
  type: 'DOCTOR' as const,
  active: true,
  ...over,
});
const list = [
  client('c1', 'Dra. Ana Pérez'),
  client('c2', 'Luis Gómez', { type: 'DENTAL_TECHNICIAN' as const }),
  client('c3', 'Marta Sol'),
  client('c4', 'marta  sol'),
  client('c5', 'Pedro Apagado', { active: false }),
];
const id = (name: string, type: 'DOCTOR' | 'DENTAL_TECHNICIAN' | null = null) =>
  matchClientByName(list, name, type)?.id ?? null;

describe('matchClientByName', () => {
  it('ignores accents, case, spaces and the title', () => {
    expect(id('  ANA   PEREZ ')).toBe('c1');
    expect(id('Doctora Ana Pérez')).toBe('c1');
    expect(id('Dr. Luis Gomez')).toBe('c2');
  });

  it('never guesses: a partial name or two clients with the same name match nobody', () => {
    expect(id('Ana')).toBeNull();
    expect(id('Ana Pérez Gil')).toBeNull();
    expect(id('Marta Sol')).toBeNull();
    expect(id('Doctor')).toBeNull();
    expect(id('')).toBeNull();
  });

  it('respects the client type when the order says it', () => {
    expect(id('Luis Gómez', 'DENTAL_TECHNICIAN')).toBe('c2');
    expect(id('Luis Gómez', 'DOCTOR')).toBeNull();
  });

  it('leaves out clients turned off', () => {
    expect(id('Pedro Apagado')).toBeNull();
  });
});
