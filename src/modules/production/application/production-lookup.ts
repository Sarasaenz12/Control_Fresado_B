/** API pública de lectura de producción para otros módulos. */
export abstract class ProductionLookup {
  /** Ids de los procedimientos que están en Entregada. */
  abstract deliveredProcedures(): Promise<Set<string>>;
}
