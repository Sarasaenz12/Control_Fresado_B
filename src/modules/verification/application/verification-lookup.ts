export interface VerifiedMilling {
  kind: 'VERIFICATION' | 'REPROCESS';
  /** Id de la verificación o del reproceso. */
  id: string;
  /** Cuándo se verificó o se registró el reproceso. */
  at: Date;
  orderId: string;
  procedureId: string;
  discId: string;
  pieces: number;
  /** Motivo del reproceso; nulo en una verificación normal. */
  reason: string | null;
}

/** API pública de lectura de fresados verificados para otros módulos (la salida a la hoja). */
export abstract class VerificationLookup {
  /** Verificaciones y reprocesos desde `from` (inclusive), los más antiguos primero. */
  abstract listSince(from: Date): Promise<VerifiedMilling[]>;
}
