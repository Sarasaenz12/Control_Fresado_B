import type { DiscRecord, DiscStatus } from '../domain/disc.js';
import type { DiscSeries } from '../domain/disc-number.js';
import type { ReturnOutcome } from '../domain/disc-return.js';
import type {
  HistoricalInfo,
  HistoricalStatus,
} from '../domain/historical-disc.js';

export interface DeliveryInput {
  discId: string;
  /** Quien recibe (Edgar). */
  recipientId: string;
  /** Quien entrega (Camila). */
  deliveredById: string;
  at: Date;
}

export interface ReturnInput {
  discId: string;
  /** Día en que se terminó de usar (`AAAA-MM-DD`). */
  endDate: string;
  outcome: ReturnOutcome;
  /** Quien registra la devolución (Camila). */
  returnedById: string;
}

export interface CorrectionInput {
  discId: string;
  series: DiscSeries;
  sequence: number;
  /** Motivo ya normalizado. */
  reason: string;
  /** Quien corrige (Camila). */
  correctedById: string;
}

/** De qué ingreso (factura de compra) salió un disco. */
export interface DiscIntakeInfo {
  id: string;
  supplier: string;
  invoiceNumber: string;
  /** Fecha de la factura (`AAAA-MM-DD`). */
  date: string;
}

/** Un periodo de uso tal como se guarda (ids de personas; los nombres los pone el servicio). */
export interface DiscUseRecord {
  deliveredAt: Date;
  recipientId: string;
  deliveredById: string;
  /** Día de la devolución (`AAAA-MM-DD`); nulo mientras sigue en uso. */
  endedOn: string | null;
  outcome: ReturnOutcome | null;
  returnedById: string | null;
}

/** Un disco que ya existía antes de Vantia, con su número de serie o su código antiguo. */
export interface NewHistoricalDisc extends HistoricalInfo {
  number: { series: DiscSeries; sequence: number } | null;
  code: string | null;
  referenceId: string;
  status: HistoricalStatus;
}

/** Desde cuándo está en uso: el instante de su entrega o, si es histórico, el día (nulo si no se sabe). */
export type OpenUse = { deliveredAt: Date } | { deliveredOn: string | null };

export interface DiscFilter {
  status?: DiscStatus;
  referenceId?: string;
  /** Solo los discos que aún no tienen número. */
  unnumbered?: boolean;
}

export type NumberStatus = 'FREE' | 'TAKEN' | 'BURNED';

/** Puerto de persistencia de discos (Prisma en producción, memoria en las pruebas). */
export abstract class DiscRepository {
  abstract list(filter: DiscFilter): Promise<DiscRecord[]>;
  abstract findById(id: string): Promise<DiscRecord | null>;
  /** Mayor secuencia usada en la serie (de cualquier disco, retirados y números quemados incluidos), o null si no hay. */
  abstract highestSequence(series: DiscSeries): Promise<number | null>;
  /** Si el número está libre, lo tiene otro disco (aunque esté retirado) o quedó quemado por una corrección. */
  abstract numberStatus(
    series: DiscSeries,
    sequence: number,
  ): Promise<NumberStatus>;
  /**
   * Asigna el número solo si el disco aún no tiene uno. La base garantiza la unicidad por (serie, secuencia):
   * dos asignaciones simultáneas del mismo número no pasan las dos.
   * Lanza `Conflict`: `NUMBER_TAKEN` si el número ya es de otro disco, `DISC_ALREADY_NUMBERED` si este ya tenía uno.
   */
  abstract assignNumber(
    id: string,
    series: DiscSeries,
    sequence: number,
  ): Promise<DiscRecord>;
  /**
   * Guarda (o quita, con null) el código histórico, ya normalizado.
   * Lanza `Conflict` (`HISTORICAL_CODE_TAKEN`) si otro disco ya lo tiene.
   */
  abstract setHistoricalCode(
    id: string,
    code: string | null,
  ): Promise<DiscRecord>;
  /**
   * Entrega atómica: en una sola transacción pasa el disco de disponible a en uso y abre su periodo de uso
   * (quién, cuándo y a quién). Solo si el disco sigue disponible y numerado en ese instante: si otra petición
   * lo entregó antes lanza `Conflict` (`DISC_NOT_AVAILABLE`) y no queda nada a medias.
   */
  abstract deliver(input: DeliveryInput): Promise<DiscRecord>;

  /** El periodo de uso abierto del disco (el que está en manos de Edgar), si lo hay. */
  abstract findOpenUse(discId: string): Promise<OpenUse | null>;
  /**
   * Devolución atómica: cierra el periodo abierto (fecha final, resultado, quién) y cambia el estado del disco
   * (agotado → retirado; reutilizable → disponible, mismo número). Solo si el disco sigue en uso: si otra petición
   * lo devolvió antes lanza `Conflict` (`DISC_NOT_IN_USE`) y no queda nada a medias.
   */
  abstract returnDisc(input: ReturnInput): Promise<DiscRecord>;

  /**
   * Corrige el número de un disco ya numerado, en una transacción: el número anterior queda **quemado** (con motivo,
   * quién y cuándo) y el disco pasa al nuevo. El nuevo debe estar libre: ni de otro disco, ni retirado, ni quemado.
   * Lanza `Conflict`: `NUMBER_TAKEN` (de otro disco), `NUMBER_BURNED` (quemado) o `DISC_NOT_NUMBERED`.
   * El disco conserva su id interno, así que sus fresados siguen enlazados.
   */
  abstract correctNumber(input: CorrectionInput): Promise<DiscRecord>;

  /** El ingreso del disco y sus periodos de uso, los más recientes primero. El disco debe existir. */
  abstract findHistory(discId: string): Promise<{
    /** Nulo en un disco histórico. */
    intake: DiscIntakeInfo | null;
    historical: HistoricalInfo | null;
    uses: DiscUseRecord[];
  }>;

  /**
   * Registra un disco histórico, sin ingreso. Lanza `Conflict` (`NUMBER_TAKEN`, `NUMBER_BURNED`,
   * `HISTORICAL_CODE_TAKEN`) o `NotFound` si la referencia no existe.
   */
  abstract registerHistorical(input: NewHistoricalDisc): Promise<DiscRecord>;
}
