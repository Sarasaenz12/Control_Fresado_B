import type { DiscSeries } from '../domain/disc-number.js';

/** Lo que otros módulos pueden saber de un disco (verificación). */
export interface DiscSummary {
  id: string;
  series: DiscSeries | null;
  sequence: number | null;
  /** ¿Salió alguna vez a producción? (tiene al menos un periodo de uso, aunque ya lo devolvieran) */
  everDelivered: boolean;
}

/** Lo que la salida a la hoja necesita de un disco: su número tal como se muestra y su referencia. */
export interface DiscExportInfo {
  /** `#228`, `PM10`, `J01`; nulo mientras Camila no le asigna número. */
  number: string | null;
  brand: string;
  discType: string;
  /** Altura en mm. */
  height: number;
}

/** Un periodo de uso de un disco (de la entrega a Edgar a su devolución). */
export interface DiscUseSummary {
  /** `#228`, `PM10`, `J01`; nulo si el disco aún no tiene número. */
  discNumber: string | null;
  referenceId: string;
  recipientId: string;
  deliveredAt: Date;
  /** Día en que se devolvió (`AAAA-MM-DD`); nulo mientras el disco sigue en uso. */
  endedOn: string | null;
  outcome: 'EXHAUSTED' | 'REUSABLE' | null;
}

/** API pública de lectura de discos para otros módulos. Quien la usa no toca las tablas. */
export abstract class DiscsLookup {
  abstract findSummary(id: string): Promise<DiscSummary | null>;
  abstract findExportInfo(id: string): Promise<DiscExportInfo | null>;
  /** Nombre del material del disco (Zirconio, PMMA…); nulo si el disco no existe. */
  abstract findMaterial(id: string): Promise<string | null>;
  /** Todos los periodos de uso, los más antiguos primero. */
  abstract listUses(): Promise<DiscUseSummary[]>;
}
