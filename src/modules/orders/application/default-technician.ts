import type { TechniciansLookup } from '../../users/index.js';

/** Con un solo técnico activo la orden nace asignada a él; con varios (o ninguno) la reparte recepción. */
export async function defaultTechnician(
  technicians: TechniciansLookup,
): Promise<string | null> {
  const active = await technicians.activeTechnicians();
  return active.length === 1 ? active[0].id : null;
}
