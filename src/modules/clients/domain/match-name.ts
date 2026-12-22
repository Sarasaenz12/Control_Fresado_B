import type { ClientRecord, ClientType } from './client.js';

/** Trato delante del nombre: unas veces se escribe y otras no. */
const TITLE = /^(?:dra?|doctora?|tecnic[oa]|tec)\.?(?:\s+|$)/;

const key = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(TITLE, '');

/**
 * El cliente activo que se llama así, sin importar tildes, mayúsculas ni el «Dr./Dra.». `type` nulo = no se sabe.
 * Si no hay ninguno o hay varios devuelve null: no se adivina de quién es una orden.
 */
export function matchClientByName<
  T extends Pick<ClientRecord, 'name' | 'type' | 'active'>,
>(clients: T[], name: string, type: ClientType | null): T | null {
  const wanted = key(name);
  if (!wanted) return null;
  const found = clients.filter(
    (c) => c.active && (!type || c.type === type) && key(c.name) === wanted,
  );
  return found.length === 1 ? found[0] : null;
}
