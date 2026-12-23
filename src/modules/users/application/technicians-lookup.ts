export interface Technician {
  id: string;
  name: string;
}

/** API pública de los técnicos del laboratorio para otros módulos (órdenes y producción). */
export abstract class TechniciansLookup {
  /** Los activos, por nombre. Uno desactivado, o que cambió de rol, deja de aparecer. */
  abstract activeTechnicians(): Promise<Technician[]>;
  /** Nombre de cualquier usuario, también inactivo; null si no existe. */
  abstract nameOf(userId: string): Promise<string | null>;
}
