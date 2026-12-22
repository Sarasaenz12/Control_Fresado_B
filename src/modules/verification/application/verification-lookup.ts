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

/** Una verificación vigente (no revertida): lo que los reportes cuentan como piezas válidas. */
export interface ValidVerification {
  verifiedAt: Date;
  orderId: string;
  procedureId: string;
  discId: string;
  pieces: number;
}

/** API pública de lectura de fresados verificados para otros módulos (la salida a la hoja). */
export abstract class VerificationLookup {
  /** Verificaciones y reprocesos desde `from` (inclusive), los más antiguos primero. */
  abstract listSince(from: Date): Promise<VerifiedMilling[]>;
  /** Piezas válidas ya asociadas a un disco, por procedimiento (sin reprocesos ni revertidas). */
  abstract validPieces(): Promise<Map<string, number>>;
  /** Verificaciones vigentes con `from <= verifiedAt < to`. Sin reprocesos ni revertidas. */
  abstract listValidBetween(from: Date, to: Date): Promise<ValidVerification[]>;
}
